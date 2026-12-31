// Only the trusted Electron main process can submit its OSR IOSurface handles.
// A Metal command buffer owns each read. JS releases the Electron texture
// after the corresponding completion fence, never just after commit().
#import <Cocoa/Cocoa.h>
#import <Metal/Metal.h>
#import <IOSurface/IOSurface.h>
#import <CoreVideo/CoreVideo.h>
#import <Syphon/Syphon.h>
#include <node_api.h>
#include <atomic>
#include <cstring>
#include <memory>
#include "input.h"

namespace StageOutput {
struct Fence {
    std::atomic<uint64_t> completed{0}, failed{0};
};
struct Sender {
    SyphonMetalServer *server = nil;
    id<MTLCommandQueue> queue = nil;
    id<MTLCommandBuffer> last = nil;
    std::shared_ptr<Fence> fence;
    uint64_t serial = 0, dropped = 0;
    void stop() {
        // Only drain on close. On the live path we never wait for the GPU.
        [last waitUntilCompleted];
        last = nil;
        [server stop];
        server = nil;
        queue = nil;
    }
};
static Sender slots[4]; // lyrics, rear layer, setlist, stage
static napi_value error(napi_env env, const char *why) {
    napi_throw_error(env, "SYPHON_ERROR", why);
    return nullptr;
}
static napi_value number(napi_env env, uint64_t val) {
    napi_value out;
    napi_create_double(env, (double)val, &out);
    return out;
}
static napi_value boolean(napi_env env, bool val) {
    napi_value out;
    napi_get_boolean(env, val, &out);
    return out;
}
static Sender *args(napi_env env, napi_callback_info info, size_t n, napi_value *argv) {
    size_t count = n;
    uint32_t i;
    if (napi_get_cb_info(env,info,&count,argv,nullptr,nullptr) != napi_ok || count != n ||
        napi_get_value_uint32(env,argv[0],&i) != napi_ok || i >= 4) return nullptr;
    return &slots[i];
}
static napi_value supported(napi_env env, napi_callback_info) {
    @autoreleasepool { return boolean(env, MTLCreateSystemDefaultDevice() != nil); }
}
static napi_value start(napi_env env, napi_callback_info info) {
    @autoreleasepool {
        napi_value a[2];
        Sender *s = args(env,info,2,a);
        char name[66];
        size_t len;
        if (!s || napi_get_value_string_utf8(env,a[1],name,sizeof(name),&len) != napi_ok ||
            !len || len > 64 || strlen(name) != len) return error(env,"Invalid Syphon sender");
        if (s->server) return error(env,"Syphon sender already running");
        id<MTLDevice> device = MTLCreateSystemDefaultDevice();
        if (!device) return error(env,"Syphon requires a Metal device");
        s->queue = [device newCommandQueue];
        if (!s->queue) return error(env,"Metal command queue unavailable");
        s->server = [[SyphonMetalServer alloc] initWithName:[NSString stringWithUTF8String:name]
                                                    device:device options:nil];
        if (!s->server) { s->stop(); return error(env,"Syphon Metal server unavailable"); }
        s->serial = s->dropped = 0;
        s->fence = std::make_shared<Fence>();
        return boolean(env,true);
    }
}
static napi_value enqueue(napi_env env, Sender *s, IOSurfaceRef surface, uint32_t w, uint32_t h) {
    if (!s || !s->server || !surface || !w || !h || IOSurfaceGetWidth(surface) != w ||
        IOSurfaceGetHeight(surface) != h) return error(env, "Invalid Syphon surface size");
    auto fence = s->fence;
    if (fence->failed.load()) return error(env,"Metal failed to deliver a Syphon frame");
    // Bound latency, including during OBS stalls or display changes.
    if (s->serial - fence->completed.load() >= 3) { ++s->dropped; return number(env,0); }
    const auto fourcc = IOSurfaceGetPixelFormat(surface);
    MTLPixelFormat fmt;
    if (fourcc == kCVPixelFormatType_32BGRA) fmt = MTLPixelFormatBGRA8Unorm;
    else if (fourcc == kCVPixelFormatType_32RGBA) fmt = MTLPixelFormatRGBA8Unorm;
    else return error(env,"Unexpected IOSurface pixel format");
    MTLTextureDescriptor *d = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:fmt
                                                width:w height:h mipmapped:NO];
    d.usage = MTLTextureUsageShaderRead;
    id<MTLTexture> texture = [s->queue.device newTextureWithDescriptor:d iosurface:surface plane:0];
    id<MTLCommandBuffer> buffer = [s->queue commandBuffer];
    if (!texture || !buffer) return error(env,"Could not import the Electron IOSurface");
    [s->server publishFrameTexture:texture onCommandBuffer:buffer imageRegion:NSMakeRect(0,0,w,h) flipped:NO];
    const uint64_t idForFrame = ++s->serial;
    [buffer addCompletedHandler:^(id<MTLCommandBuffer> cmd) {
        if (cmd.status != MTLCommandBufferStatusCompleted) ++fence->failed;
        fence->completed.store(idForFrame);
    }];
    s->last = buffer;
    [buffer commit];
    return number(env,idForFrame);
}
static napi_value publish(napi_env env, napi_callback_info info) {
    @autoreleasepool {
        napi_value a[4];
        Sender *s = args(env,info,4,a);
        IOSurfaceRef surface = nullptr;
        void *data = nullptr;
        size_t size = 0;
        uint32_t w,h;
        if (!s || napi_get_buffer_info(env,a[1],&data,&size) != napi_ok || !data || size != sizeof(surface) ||
            napi_get_value_uint32(env,a[2],&w) != napi_ok || napi_get_value_uint32(env,a[3],&h) != napi_ok)
            return error(env,"Missing local Electron IOSurface");
        memcpy(&surface,data,sizeof(surface));
        return enqueue(env,s,surface,w,h);
    }
}
static napi_value status(napi_env env,napi_callback_info info) {
    @autoreleasepool {
        napi_value a[1], result;
        Sender *s = args(env,info,1,a);
        if (!s) return error(env,"Invalid sender");
        const auto completed = s->fence ? s->fence->completed.load() : 0;
        const auto errors = s->fence ? s->fence->failed.load() : 0;
        napi_create_object(env,&result);
        napi_set_named_property(env,result,"sourceCopyCompletedSequence",number(env,completed));
        napi_set_named_property(env,result,"framesSent",number(env,completed > errors ? completed-errors : 0));
        napi_set_named_property(env,result,"framesDropped",number(env,s->dropped));
        napi_set_named_property(env,result,"errors",number(env,errors));
        napi_set_named_property(env,result,"stopped",boolean(env,!s->server || errors != 0));
        napi_set_named_property(env,result,"hasClients",boolean(env,s->server.hasClients));
        return result;
    }
}
static napi_value stop(napi_env env,napi_callback_info info) {
    @autoreleasepool {
        napi_value a[1];
        Sender *s = args(env,info,1,a);
        if (!s) return error(env,"Invalid sender");
        s->stop();
        return boolean(env,true);
    }
}
#ifdef STAGE_TEST
static napi_value testFrame(napi_env env,napi_callback_info info) {
    @autoreleasepool {
        napi_value a[1];
        Sender *s = args(env,info,1,a);
        if (!s || !s->server) return error(env,"Expected open test sender");
        static IOSurfaceRef surface = nullptr;
        constexpr int w=1920, h=1080;
        if (!surface) {
            NSDictionary *desc = @{(__bridge id)kIOSurfaceWidth:@(w),(__bridge id)kIOSurfaceHeight:@(h),
                (__bridge id)kIOSurfaceBytesPerElement:@4,(__bridge id)kIOSurfacePixelFormat:@(kCVPixelFormatType_32BGRA)};
            surface=IOSurfaceCreate((__bridge CFDictionaryRef)desc);
            if (!surface) return error(env,"Test surface unavailable");
            IOSurfaceLock(surface,0,nullptr);
            auto base = (uint8_t*)IOSurfaceGetBaseAddress(surface);
            for(int y=0;y<h;y++){
                auto p = (uint32_t*)(base + IOSurfaceGetBytesPerRow(surface)*y);
                for(int x=0;x<w;x++) p[x] = y < h/2 ? (x < w/2 ? 0xffff0000U : 0U) : 0x80000080U;
            }
            IOSurfaceUnlock(surface,0,nullptr);
        }
        return enqueue(env,s,surface,w,h);
    }
}
#endif
static void cleanup(void*) { @autoreleasepool { for (auto &s : slots) s.stop(); } }
static napi_value init(napi_env env,napi_value exports) {
    napi_property_descriptor props[] = {
        {"supported",nullptr,supported}, {"start",nullptr,start}, {"publish",nullptr,publish},
        {"status",nullptr,status}, {"stop",nullptr,stop},
#ifdef STAGE_TEST
        {"testFrame",nullptr,testFrame},
#endif
    };
    napi_define_properties(env,exports,sizeof(props)/sizeof(*props),props);
    napi_add_env_cleanup_hook(env,cleanup,nullptr);
    StageInput::Register(env,exports);
    return exports;
}
} // namespace StageOutput
NAPI_MODULE(stage_syphon, StageOutput::init)
