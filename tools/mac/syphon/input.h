#pragma once

#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#import <IOSurface/IOSurface.h>
#import <CoreVideo/CoreVideo.h>
#import <Syphon/Syphon.h>
#include <node_api.h>
#include <atomic>
#include <chrono>
#include <memory>

// Read only on the addon's JS thread. Syphon publishes one mutable texture;
// Electron needs an immutable image for as long as any renderer holds it.
namespace StageInput {
using Clock = std::chrono::steady_clock;
constexpr size_t gridBytes = 96 * 96 * 4;

static NSString *text(id value) {
  return [value isKindOfClass:NSString.class] ? value : @"";
}

static bool isVTS(NSString *value) {
  NSArray *words = [value.lowercaseString componentsSeparatedByCharactersInSet:
                     NSCharacterSet.alphanumericCharacterSet.invertedSet];
  return [words containsObject:@"vts"] || [[words componentsJoinedByString:@""] containsString:@"vtubestudio"];
}

// Never guess between two performers, or connect a PGM/lyrics feed to itself.
static NSDictionary *selectSource(NSArray *servers, NSString *wanted) {
  int best = 0;
  NSDictionary *choice = nil;
  for (NSDictionary *server in servers) {
    NSString *name = text(server[SyphonServerDescriptionNameKey]);
    NSString *app = text(server[SyphonServerDescriptionAppNameKey]);
    if ([app.lowercaseString containsString:@"elitesand"] || [name.lowercaseString hasPrefix:@"elitesand"]) {
#ifdef STAGE_TEST
      // Only the second, out-of-process CI monitor may watch the program.
      if (![wanted isEqualToString:@"Elitesand Live Stage"] || ![name isEqualToString:wanted]) continue;
#else
      continue;
#endif
    }
    if (!text(server[SyphonServerDescriptionUUIDKey]).length) continue;
    int score = 0;
    if (wanted.length) score = [name isEqualToString:wanted] ? 3 : 0;
    else if (isVTS(name) || isVTS(app)) score = 2;
    else if ([app.lowercaseString isEqualToString:@"ndisyphon"]) score = 1;
    if (score > best) { best = score; choice = server; }
    else if (score == best) choice = nil;
  }
  return choice;
}

struct Slot {
  IOSurfaceRef surface = nullptr;
  id<MTLTexture> image = nil;
  id<MTLBuffer> grid = nil;
  id<MTLCommandBuffer> copy = nil;
  uint64_t seq = 0; // Nonzero until an unread frame is dropped or Electron releases it.
  bool retired = false;

  ~Slot() { clear(); }
  void clear() {
    image = nil;
    grid = nil;
    if (surface) CFRelease(surface);
    surface = nullptr;
  }
  bool prepare(id<MTLDevice> device, NSUInteger w, NSUInteger h) {
    if (image && image.width == w && image.height == h) return true;
    clear();
    const size_t row = IOSurfaceAlignProperty(kIOSurfaceBytesPerRow, w * 4);
    NSDictionary *properties = @{
      (__bridge NSString *)kIOSurfaceWidth: @(w),
      (__bridge NSString *)kIOSurfaceHeight: @(h),
      (__bridge NSString *)kIOSurfaceBytesPerElement: @4,
      (__bridge NSString *)kIOSurfaceBytesPerRow: @(row),
      (__bridge NSString *)kIOSurfacePixelFormat: @(kCVPixelFormatType_32BGRA)
    };
    surface = IOSurfaceCreate((__bridge CFDictionaryRef)properties);
    if (!surface) return false;
    MTLTextureDescriptor *desc = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm
                                      width:w height:h mipmapped:NO];
    desc.usage = MTLTextureUsageShaderRead;
    image = [device newTextureWithDescriptor:desc iosurface:surface plane:0];
    grid = [device newBufferWithLength:gridBytes options:MTLResourceStorageModeShared];
    if (!image || !grid) { clear(); return false; }
    return true;
  }
};

// Same texel centres as performer.js. Only this 36 KiB grid crosses to JS.
static const char *gridKernel = R"metal(
#include <metal_stdlib>
using namespace metal;
kernel void stageGrid(texture2d<float, access::read> image [[texture(0)]],
                      device uchar4 *grid [[buffer(0)]], uint2 p [[thread_position_in_grid]]) {
  uint2 size(image.get_width(), image.get_height());
  uint2 q = ((p * 2u + 1u) * size) / 192u;
  grid[p.y * 96u + p.x] = uchar4(round(image.read(q) * 255.0f));
}
)metal";

struct Receiver {
  NSString *wanted = nil;
  NSDictionary *source = nil;
  SyphonMetalClient *client = nil;
  std::shared_ptr<std::atomic<bool>> fresh;
  Clock::time_point scanAt{}, lastSignal{};
  id<MTLDevice> device = nil;
  id<MTLCommandQueue> queue = nil;
  id<MTLComputePipelineState> pipeline = nil;
  Slot slots[4];
  uint64_t sequence = 0, delivered = 0;

  ~Receiver() { disconnect(); }
  void disconnect() {
    [client stop];
    client = nil;
    source = nil;
    fresh.reset();
    lastSignal = {};
    for (auto &slot : slots) {
      // A committed Metal command retains its resources until completion.
      // Keep its fence for backpressure but do not hold stale images open.
      if (slot.copy) slot.retired = true;
      if (slot.copy || !slot.seq) slot.clear();
    }
  }
  void discover() {
#ifdef STAGE_TEST
    // Plain Node used by the smoke test has no AppKit event loop.
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true);
#endif
    auto now = Clock::now();
    if (now < scanAt) return;
    scanAt = now + std::chrono::milliseconds(500);
    NSDictionary *selected = selectSource(SyphonServerDirectory.sharedDirectory.servers, wanted);
    if (source && (!client.isValid || ![source[SyphonServerDescriptionUUIDKey]
          isEqual:selected[SyphonServerDescriptionUUIDKey]])) disconnect();
    source = selected;
  }
  bool connect() {
    if (client) return client.isValid;
    if (!device) device = MTLCreateSystemDefaultDevice();
    if (!device) return false;
    if (!queue) queue = [device newCommandQueue];
    if (!pipeline) {
      id<MTLLibrary> lib = [device newLibraryWithSource:[NSString stringWithUTF8String:gridKernel]
                                                 options:nil error:nullptr];
      id<MTLFunction> kernel = [lib newFunctionWithName:@"stageGrid"];
      if (kernel) pipeline = [device newComputePipelineStateWithFunction:kernel error:nullptr];
    }
    if (!pipeline || !queue) return false;
    // The asynchronous callback captures a flag unique to this connection,
    // never an environment, JS function, slot or receiver.
    auto signal = std::make_shared<std::atomic<bool>>(false);
    client = [[SyphonMetalClient alloc] initWithServerDescription:source device:device options:nil
      newFrameHandler:^(SyphonMetalClient *sender) { signal->store(true); }];
    fresh = signal;
    return client.isValid;
  }
  bool frameAvailable() {
    // The IOSurface seed can advance just before the publish notification.
    // Poll it only on first connection or if notifications have stopped.
    auto now = Clock::now();
    if (fresh->exchange(false)) { lastSignal = now; return true; }
    return now - lastSignal > std::chrono::milliseconds(100) && client.hasNewFrame;
  }
  bool submit(Slot &slot, id<MTLTexture> frame) {
    const NSUInteger w = frame.width, h = frame.height;
    if (!w || !h || w > 8192 || h > 9216 || w * h > 33554432 ||
        frame.pixelFormat != MTLPixelFormatBGRA8Unorm || !slot.prepare(device, w, h)) return false;
    id<MTLCommandBuffer> cmd = [queue commandBuffer];
    id<MTLBlitCommandEncoder> blit = [cmd blitCommandEncoder];
    if (!blit) return false;
    // SyphonMetalClient supplies top-left BGRA. Preserve every channel as-is.
    [blit copyFromTexture:frame sourceSlice:0 sourceLevel:0 sourceOrigin:MTLOriginMake(0,0,0)
               sourceSize:MTLSizeMake(w,h,1) toTexture:slot.image destinationSlice:0 destinationLevel:0
        destinationOrigin:MTLOriginMake(0,0,0)];
    [blit endEncoding];
    id<MTLComputeCommandEncoder> compute = [cmd computeCommandEncoder];
    if (!compute) return false;
    [compute setComputePipelineState:pipeline];
    [compute setTexture:slot.image atIndex:0];
    [compute setBuffer:slot.grid offset:0 atIndex:0];
    [compute dispatchThreadgroups:MTLSizeMake(12,12,1) threadsPerThreadgroup:MTLSizeMake(8,8,1)];
    [compute endEncoding];
    slot.copy = cmd;
    slot.retired = false;
    slot.seq = ++sequence;
    [cmd commit];
    return true;
  }
  Slot *borrowed(int64_t seq) {
    for (auto &slot : slots)
      if (seq > 0 && slot.seq == uint64_t(seq) && !slot.copy) return &slot;
    return nullptr;
  }
  Slot *poll(const char *&error) {
    discover();
    Slot *latest = nullptr, *available = nullptr;
    int copying = 0;
    for (auto &slot : slots) {
      if (slot.copy) {
        const auto status = slot.copy.status;
        if (status == MTLCommandBufferStatusError) {
          slot.copy = nil;
          slot.seq = 0;
          error = "Syphon input Metal command failed";
        } else if (status == MTLCommandBufferStatusCompleted) {
          slot.copy = nil;
          if (!slot.retired && slot.seq > delivered && (!latest || slot.seq > latest->seq)) {
            if (latest) latest->seq = 0;
            latest = &slot;
          } else slot.seq = 0;
        } else ++copying;
      }
      if (!slot.seq) available = &slot;
    }
    if (!error && source && available && copying < 2) {
      if (!connect()) {
        disconnect();
        error = "Syphon input requires a valid server and a Metal device";
      } else if (frameAvailable()) {
        id<MTLTexture> frame = [client newFrameImage];
        if (frame && !submit(*available, frame)) error = "Cannot copy Syphon input";
      }
    }
    if (error && latest) latest->seq = 0;
    else if (latest) delivered = latest->seq;
    return latest;
  }
};

static Receiver *receiver(napi_env env, napi_callback_info info, size_t n = 0, napi_value *args = nullptr) {
  void *data = nullptr;
  if (napi_get_cb_info(env, info, &n, args, nullptr, &data) != napi_ok) return nullptr;
  return static_cast<Receiver *>(data);
}
static napi_value empty(napi_env env) {
  napi_value v; napi_get_null(env, &v); return v;
}
static napi_value fail(napi_env env, const char *reason) {
  napi_throw_error(env, nullptr, reason); return nullptr;
}
static napi_value frame(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    const char *error = nullptr;
    auto *slot = receiver(env, info)->poll(error);
    if (error) return fail(env, error);
    if (!slot) return empty(env);
    napi_value obj, v;
    napi_create_object(env, &obj);
    auto number = [&](const char *name, int64_t value) {
      napi_create_int64(env, value, &v); napi_set_named_property(env, obj, name, v);
    };
    number("seq", slot->seq); number("width", slot->image.width); number("height", slot->image.height);
    number("matte", 0);
    napi_create_string_utf8(env, "bgra", NAPI_AUTO_LENGTH, &v); napi_set_named_property(env, obj, "pixelFormat", v);
    if (napi_create_buffer_copy(env, sizeof(IOSurfaceRef), &slot->surface, nullptr, &v) != napi_ok ||
        napi_set_named_property(env, obj, "ioSurface", v) != napi_ok ||
        napi_create_buffer_copy(env, gridBytes, slot->grid.contents, nullptr, &v) != napi_ok ||
        napi_set_named_property(env, obj, "grid", v) != napi_ok) {
      slot->seq = 0;
      return fail(env, "Cannot export Syphon input");
    }
    return obj;
  }
}
static napi_value release(napi_env env, napi_callback_info info) {
  napi_value arg; int64_t seq;
  auto *rx = receiver(env, info, 1, &arg);
  if (napi_get_value_int64(env, arg, &seq) == napi_ok) {
    auto *slot = rx->borrowed(seq);
    if (slot) { slot->seq = 0; if (!rx->client) slot->clear(); }
  }
  return empty(env);
}
static napi_value closeInput(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    auto *rx = receiver(env, info);
    rx->disconnect();
    rx->scanAt = {};
    return empty(env);
  }
}
static napi_value setInput(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    napi_value arg;
    auto *rx = receiver(env, info, 1, &arg);
    char bytes[1025]; size_t size;
    if (napi_get_value_string_utf8(env, arg, nullptr, 0, &size) != napi_ok || size >= sizeof bytes ||
        napi_get_value_string_utf8(env, arg, bytes, sizeof bytes, &size) != napi_ok)
      return fail(env, "Invalid Syphon source name");
    rx->wanted = [[NSString alloc] initWithBytes:bytes length:size encoding:NSUTF8StringEncoding];
    return closeInput(env, info);
  }
}
static napi_value findSender(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    auto *rx = receiver(env, info);
    rx->discover();
    if (!rx->source) return empty(env);
    NSString *name = text(rx->source[SyphonServerDescriptionNameKey]);
    if (!name.length) name = text(rx->source[SyphonServerDescriptionAppNameKey]);
    napi_value obj, adapter, v;
    napi_create_object(env, &obj); napi_create_object(env, &adapter);
    napi_create_string_utf8(env, name.UTF8String, NAPI_AUTO_LENGTH, &v); napi_set_named_property(env, obj, "name", v);
    napi_get_boolean(env, true, &v);
    napi_set_named_property(env, obj, "found", v); napi_set_named_property(env, adapter, "current", v);
    napi_set_named_property(env, obj, "adapter", adapter);
    return obj;
  }
}

#ifdef STAGE_TEST
// Exercise the same directory policy on machines without a Metal device.
static napi_value testSelection(napi_env env, napi_callback_info) {
  @autoreleasepool {
    auto server = [](NSString *app, NSString *name) {
      return @{SyphonServerDescriptionNameKey:name, SyphonServerDescriptionAppNameKey:app,
               SyphonServerDescriptionUUIDKey:NSUUID.UUID.UUIDString};
    };
    NSDictionary *camera = server(@"Camera", @"Webcam");
    NSDictionary *own = server(@"Elitesand Pro", @"VTS");
    NSDictionary *pgm = server(@"NDISyphon", @"Elitesand Live Stage");
    NSDictionary *bridge = server(@"NDISyphon", @"Laptop");
    NSDictionary *other = server(@"NDISyphon", @"Studio");
    NSDictionary *vts = server(@"NDISyphon", @"Laptop (VTube Studio)");
    NSDictionary *second = server(@"VTubeStudio", @"Avatar");
    NSDictionary *sameName = server(@"NDISyphon", @"Avatar");
    if (selectSource(@[camera, own, pgm], @"") || selectSource(@[own], @"VTS"))
      return fail(env, "Unrelated source or output feedback");
    if (selectSource(@[camera, bridge], @"") != bridge ||
        selectSource(@[other, bridge, vts], @"") != vts ||
        selectSource(@[vts, bridge], @"") != vts)
      return fail(env, "VTS source priority");
    if (selectSource(@[bridge, other], @"") || selectSource(@[vts, second, other], @"") ||
        selectSource(@[second, sameName], @"Avatar") || selectSource(@[second], @"Missing") ||
        selectSource(@[vts, second], @"Avatar") != second)
      return fail(env, "Ambiguous or missing source");
    return empty(env);
  }
}

// Read a single pixel for the independent macOS test binary only.
static napi_value readTestPixel(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    napi_value args[3]; int64_t seq; uint32_t x, y;
    auto *rx = receiver(env, info, 3, args);
    if (napi_get_value_int64(env, args[0], &seq) != napi_ok ||
        napi_get_value_uint32(env, args[1], &x) != napi_ok ||
        napi_get_value_uint32(env, args[2], &y) != napi_ok) return empty(env);
    auto *slot = rx->borrowed(seq);
    if (!slot || x >= slot->image.width || y >= slot->image.height) return empty(env);
    id<MTLBuffer> data = [rx->device newBufferWithLength:256 options:MTLResourceStorageModeShared];
    id<MTLCommandBuffer> cmd = [rx->queue commandBuffer];
    id<MTLBlitCommandEncoder> blit = [cmd blitCommandEncoder];
    if (!data || !blit) return fail(env, "Cannot probe input pixel");
    [blit copyFromTexture:slot->image sourceSlice:0 sourceLevel:0 sourceOrigin:MTLOriginMake(x,y,0)
               sourceSize:MTLSizeMake(1,1,1) toBuffer:data destinationOffset:0
    destinationBytesPerRow:256 destinationBytesPerImage:256];
    [blit endEncoding]; [cmd commit]; [cmd waitUntilCompleted];
    if (cmd.status != MTLCommandBufferStatusCompleted) return fail(env, "Cannot read input pixel");
    auto *p = static_cast<uint8_t *>(data.contents);
    napi_value result, channel; napi_create_array_with_length(env, 4, &result);
    const int order[] = {2,1,0,3};
    for (int i = 0; i < 4; ++i) {
      napi_create_uint32(env, p[order[i]], &channel); napi_set_element(env, result, i, channel);
    }
    return result;
  }
}
#endif

static void Register(napi_env env, napi_value exports) {
  auto *rx = new Receiver;
  napi_add_env_cleanup_hook(env, [](void *data) { @autoreleasepool { delete static_cast<Receiver *>(data); } }, rx);
  auto method = [&](const char *name, napi_callback cb) {
    napi_value f;
    napi_create_function(env, name, NAPI_AUTO_LENGTH, cb, rx, &f);
    napi_set_named_property(env, exports, name, f);
  };
  method("frame", frame);
  method("release", release);
  method("closeInput", closeInput);
  method("setInput", setInput);
  method("findSender", findSender);
#ifdef STAGE_TEST
  method("testSelection", testSelection);
  method("readTestPixel", readTestPixel);
#endif
}
} // namespace StageInput
