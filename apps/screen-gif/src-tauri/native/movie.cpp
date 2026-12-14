#include "movie.h"
#include <windows.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <wrl/client.h>
#include <initializer_list>
#include <memory>
#include <new>

using Microsoft::WRL::ComPtr;

#define CHECK(call) do { HRESULT hr_ = (call); if (FAILED(hr_)) return hr_; } while (0)

struct Movie {
    bool com = false;
    bool media = false;
    ComPtr<IMFSinkWriter> writer;
    DWORD stream = 0;
    UINT32 width, height;

    ~Movie() {
        writer.Reset();
        if (media) MFShutdown();
        if (com) CoUninitialize();
    }

    HRESULT setup(const wchar_t *path, UINT32 fps, UINT32 bitrate) {
        CHECK(CoInitializeEx(nullptr, COINIT_MULTITHREADED));
        com = true;
        CHECK(MFStartup(MF_VERSION));
        media = true;
        ComPtr<IMFAttributes> attributes;
        CHECK(MFCreateAttributes(&attributes, 2));
        CHECK(attributes->SetGUID(MF_TRANSCODE_CONTAINERTYPE, MFTranscodeContainerType_MPEG4));
        CHECK(attributes->SetUINT32(MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, TRUE));
        CHECK(MFCreateSinkWriterFromURL(path, nullptr, attributes.Get(), &writer));

        ComPtr<IMFMediaType> output, input;
        CHECK(MFCreateMediaType(&output));
        CHECK(MFCreateMediaType(&input));
        for (auto type : {output.Get(), input.Get()}) {
            CHECK(type->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video));
            CHECK(type->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive));
            CHECK(MFSetAttributeSize(type, MF_MT_FRAME_SIZE, width, height));
            CHECK(MFSetAttributeRatio(type, MF_MT_FRAME_RATE, fps, 1));
            CHECK(MFSetAttributeRatio(type, MF_MT_PIXEL_ASPECT_RATIO, 1, 1));
            CHECK(type->SetUINT32(MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT709));
            CHECK(type->SetUINT32(MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_16_235));
        }
        CHECK(output->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_H264));
        CHECK(output->SetUINT32(MF_MT_AVG_BITRATE, bitrate));
        CHECK(writer->AddStream(output.Get(), &stream));
        CHECK(input->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_NV12));
        CHECK(input->SetUINT32(MF_MT_DEFAULT_STRIDE, width));
        CHECK(writer->SetInputMediaType(stream, input.Get(), nullptr));
        return writer->BeginWriting();
    }
};

// NV12는 밝기를 픽셀별로, 두 색차를 2x2 영역별로 저장한다. BT.709 제한 범위로 변환한다.
static void toNV12(const uint8_t *rgba, BYTE *yPlane, UINT32 width, UINT32 height) {
    BYTE *uv = yPlane + width * height;
    for (UINT32 y = 0; y < height; y += 2) {
        for (UINT32 x = 0; x < width; x += 2) {
            int r = 0, g = 0, b = 0;
            for (UINT32 dy = 0; dy < 2; ++dy) {
                for (UINT32 dx = 0; dx < 2; ++dx) {
                    UINT32 i = (y + dy) * width + x + dx;
                    const uint8_t *p = rgba + 4 * i;
                    r += p[0];
                    g += p[1];
                    b += p[2];
                    yPlane[i] = static_cast<BYTE>(16 + ((47*p[0] + 157*p[1] + 16*p[2] + 128) >> 8));
                }
            }
            *uv++ = static_cast<BYTE>(128 + ((-26*r - 86*g + 112*b + 512) >> 10));
            *uv++ = static_cast<BYTE>(128 + ((112*r - 102*g - 10*b + 512) >> 10));
        }
    }
}

int32_t movie_create(const char *path, uint32_t width, uint32_t height,
                     uint32_t fps, uint32_t bitrate, void **out) {
    int count = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path, -1, nullptr, 0);
    if (!count) return HRESULT_FROM_WIN32(GetLastError());
    std::unique_ptr<wchar_t[]> wide(new (std::nothrow) wchar_t[count]);
    std::unique_ptr<Movie> movie(new (std::nothrow) Movie);
    if (!wide || !movie) return E_OUTOFMEMORY;
    if (!MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path, -1, wide.get(), count))
        return HRESULT_FROM_WIN32(GetLastError());
    movie->width = width;
    movie->height = height;
    CHECK(movie->setup(wide.get(), fps, bitrate));
    *out = movie.release();
    return S_OK;
}

int32_t movie_append(void *handle, const uint8_t *rgba, int64_t start, int64_t duration) {
    auto &movie = *static_cast<Movie *>(handle);
    DWORD size = movie.width * movie.height * 3 / 2;
    ComPtr<IMFMediaBuffer> buffer;
    CHECK(MFCreateMemoryBuffer(size, &buffer));
    BYTE *data = nullptr;
    CHECK(buffer->Lock(&data, nullptr, nullptr));
    toNV12(rgba, data, movie.width, movie.height);
    CHECK(buffer->Unlock());
    CHECK(buffer->SetCurrentLength(size));
    ComPtr<IMFSample> sample;
    CHECK(MFCreateSample(&sample));
    CHECK(sample->AddBuffer(buffer.Get()));
    CHECK(sample->SetSampleTime(start));
    CHECK(sample->SetSampleDuration(duration));
    return movie.writer->WriteSample(movie.stream, sample.Get());
}

int32_t movie_finish(void *handle) {
    return static_cast<Movie *>(handle)->writer->Finalize();
}

void movie_destroy(void *handle) {
    delete static_cast<Movie *>(handle);
}
