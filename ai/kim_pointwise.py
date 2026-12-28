"""Optional pointwise kernels for the original Windows Kim CUDA worker.

Build in memory with PyTorch's NVRTC. All reductions, STFT, attention, GEMMs
and overlap-add stay with the installed libraries. No files or process-wide
driver settings are changed. See kim_cuda.py for eligibility and bit checks.
"""
import ctypes as ct
from pathlib import Path

_SOURCE = rb"""
// Kim inference pointwise kernels. PyTorch retains every reduction, matmul and attention.
__device__ __forceinline__ unsigned short half_rn(float x) {
    unsigned short r;
    asm("cvt.rn.f16.f32 %0, %1;" : "=h"(r) : "f"(x));
    return r;
}
__device__ __forceinline__ float expand(unsigned short x) {
    float f;
    asm("cvt.f32.f16 %0, %1;" : "=f"(f) : "h"(x));
    return f;
}
__device__ __forceinline__ unsigned int pair_of(float a,float b) {
    return ((unsigned int)half_rn(b) << 16) | half_rn(a);
}
extern "C" __global__ void rotate(const unsigned int* __restrict__ src,const float2* __restrict__ c,
                                 const float2* __restrict__ s,unsigned int* __restrict__ result,
                                 int n,int sb,int sh,int st) {
    const int i=blockIdx.x*blockDim.x+threadIdx.x;
    if (i>=n*32) return;
    int t=i>>5,d=i&31,h=blockIdx.y&7,b=blockIdx.y>>3;
    unsigned int p=src[b*sb+h*sh+t*st+d];
    float a=expand(p&0xffff), w=expand(p>>16);
    float2 co=c[i],si=s[i];
    result[blockIdx.y*n*32+i]=pair_of(__fadd_rn(__fmul_rn(a,co.x),__fmul_rn(-w,si.x)),__fadd_rn(__fmul_rn(w,co.y),__fmul_rn(a,si.y)));
}
__device__ __forceinline__ float scale_by(float a,float d,float gain,float scale){
    return __fmul_rn(__fmul_rn(__fdiv_rn(a,d),scale),gain);
}
extern "C" __global__ void normalize(const float4* __restrict__ x,const float* __restrict__ den,
                                    const float4* __restrict__ gain,void* __restrict__ out,
                                    int count,float scale,int packed){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=count)return;
    float4 v=x[i],g=gain[i%96];
    float d=den[i/96];
    float a=scale_by(v.x,d,g.x,scale),b=scale_by(v.y,d,g.y,scale);
    float c=scale_by(v.z,d,g.z,scale),e=scale_by(v.w,d,g.w,scale);
    if(packed) ((uint2*)out)[i]=make_uint2(pair_of(a,b),pair_of(c,e));
    else ((float4*)out)[i]=make_float4(a,b,c,e);
}
"""
_P = ct.c_void_p
_I = ct.c_int


def _check(status):
    if status:
        raise RuntimeError(f"CUDA API status {status}")


def _compile(torch):
    compiler = Path(torch.__file__).parent / "lib" / "nvrtc64_120_0.dll"
    nvrtc = ct.WinDLL(str(compiler))
    program = _P()
    _check(nvrtc.nvrtcCreateProgram(ct.byref(program), _SOURCE, b"kim.cu", 0, None, None))
    try:
        arch = b"--gpu-architecture=sm_%d%d" % torch.cuda.get_device_capability()
        options = (ct.c_char_p * 3)(arch, b"--std=c++14", b"--fmad=false")
        _check(nvrtc.nvrtcCompileProgram(program, len(options), options))
        size = ct.c_size_t()
        _check(nvrtc.nvrtcGetCUBINSize(program, ct.byref(size)))
        if not 0 < size.value < 8 * 1024 * 1024:
            raise ValueError("Unexpected Kim kernel size")
        image = ct.create_string_buffer(size.value)
        _check(nvrtc.nvrtcGetCUBIN(program, image))
        return image
    finally:
        nvrtc.nvrtcDestroyProgram(ct.byref(program))


class Pointwise:
    def __init__(self, torch, stack):
        self.torch = torch
        self.driver = ct.WinDLL("nvcuda.dll", winmode=0x800)
        self.device = torch.device("cuda", torch.cuda.current_device())
        self.module = _P()
        self.rotate_fn, self.norm_fn = _P(), _P()
        image = _compile(torch)
        _check(self.driver.cuModuleLoadData(ct.byref(self.module), image))
        stack.callback(self.driver.cuModuleUnload, self.module)
        _check(self.driver.cuModuleGetFunction(ct.byref(self.rotate_fn), self.module, b"rotate"))
        _check(self.driver.cuModuleGetFunction(ct.byref(self.norm_fn), self.module, b"normalize"))

    def _run(self, kernel, width, height, *args):
        torch = self.torch
        if torch.cuda.current_device() != self.device.index:
            raise ValueError("CUDA device changed")
        stream = _P(torch.cuda.current_stream().cuda_stream)
        params = [_P(v.data_ptr()) if isinstance(v, torch.Tensor) else v for v in args]
        pointers = (_P * len(params))(*(ct.addressof(value) for value in params))
        _check(self.driver.cuLaunchKernel(kernel, (width + 255) // 256, height, 1,
                                          256, 1, 1, 0, stream, pointers, None))

    def rotate(self, x, cos, sin):
        torch = self.torch
        if (x.device != self.device or cos.device != x.device or sin.device != x.device
                or x.is_neg() or cos.is_neg() or sin.is_neg()
                or x.dtype != torch.float16 or cos.dtype != torch.float32 or sin.dtype != cos.dtype
                or x.ndim != 4 or x.size(1) != 8 or x.size(3) != 64 or x.stride(3) != 1
                or (x.size(0), x.size(2)) not in ((60, 1101), (1101, 60))
                or cos.shape != x.shape[2:] or sin.shape != cos.shape or x.data_ptr() % 4
                or not all(0 < s < (1 << 23) and s % 2 == 0 for s in x.stride()[:3])):
            raise ValueError("Unsupported Kim rotation layout")
        cos, sin = cos.contiguous(), sin.contiguous()
        if cos.data_ptr() % 8 or sin.data_ptr() % 8:
            raise ValueError("Unaligned Kim rotation factors")
        # Kernel addresses are in pairs of half values. Ensure all index
        # arithmetic fits int32, even for nonstandard views of the QKV tensor.
        if sum((extent - 1) * stride for extent, stride in zip(x.shape, x.stride())) >= 1 << 31:
            raise ValueError("Kim rotation stride exceeds int32")
        y = torch.empty(x.shape, device=x.device, dtype=x.dtype)
        length = x.size(2)
        self._run(self.rotate_fn, length * 32, x.size(0) * 8, x, cos, sin, y, _I(length),
                  *(_I(s // 2) for s in x.stride()[:3]))
        return y

    def normalize(self, x, denom, gain, scale, packed):
        torch = self.torch
        if (x.ndim != 3 or x.shape[-1] != 384 or x.shape[:2] not in ((60, 1101), (1101, 60))
                or gain.shape != (384,) or denom.shape != (*x.shape[:2], 1)
                or not all(v.dtype == torch.float32 and v.device == self.device and v.is_contiguous()
                           and not v.is_neg() and v.data_ptr() % 16 == 0 for v in (x, denom, gain))):
            raise ValueError("Unsupported Kim normalization layout")
        y = torch.empty(x.shape, device=x.device, dtype=torch.float16 if packed else torch.float32)
        count = x.numel() // 4
        self._run(self.norm_fn, count, 1, x, denom, gain, y, _I(count), ct.c_float(scale), _I(int(packed)))
        return y
