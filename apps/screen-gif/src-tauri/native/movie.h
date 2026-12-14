#pragma once
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// 한 변환 스레드에서만 호출한다. 경로는 UTF-8, 시간은 100ns 단위다.
// 생성에 성공하면 저장 여부와 관계없이 마지막에 movie_destroy를 호출한다.
int32_t movie_create(const char *path, uint32_t width, uint32_t height,
                     uint32_t fps, uint32_t bitrate, void **out);
int32_t movie_append(void *handle, const uint8_t *rgba, int64_t start, int64_t duration);
int32_t movie_finish(void *handle);
void movie_destroy(void *handle);

#ifdef __cplusplus
}
#endif
