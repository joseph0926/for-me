#import <AVFoundation/AVFoundation.h>
#import "movie.h"

@interface ScreenMovie : NSObject
@property(nonatomic, strong) AVAssetWriter *writer;
@property(nonatomic, strong) AVAssetWriterInput *input;
@property(nonatomic, assign) CMVideoFormatDescriptionRef format;
@property(nonatomic, assign) CVPixelBufferPoolRef pool;
@end

@implementation ScreenMovie
- (void)dealloc {
    if (_format) CFRelease(_format);
    if (_pool) CVPixelBufferPoolRelease(_pool);
}
@end

static int32_t failure(AVAssetWriter *writer) {
    return writer.error.code ? (int32_t)writer.error.code : -1;
}

int32_t movie_create(const char *path, uint32_t width, uint32_t height,
                     uint32_t fps, uint32_t bitrate, void **out) {
    @autoreleasepool {
        NSError *error = nil;
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
        AVAssetWriter *writer = [[AVAssetWriter alloc] initWithURL:url
            fileType:AVFileTypeMPEG4 error:&error];
        if (!writer) return error.code ?: -1;
        NSDictionary *settings = @{
            AVVideoCodecKey: AVVideoCodecTypeH264,
            AVVideoWidthKey: @(width), AVVideoHeightKey: @(height),
            AVVideoCompressionPropertiesKey: @{
                AVVideoAverageBitRateKey: @(bitrate),
                AVVideoExpectedSourceFrameRateKey: @(fps),
                AVVideoAllowFrameReorderingKey: @NO
            }
        };
        if (![writer canApplyOutputSettings:settings forMediaType:AVMediaTypeVideo]) return -2;
        AVAssetWriterInput *input = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo
            outputSettings:settings];
        input.expectsMediaDataInRealTime = YES;
        input.mediaTimeScale = 60000;
        if (![writer canAddInput:input]) return -3;
        [writer addInput:input];

        NSDictionary *attrs = @{
            (id)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA),
            (id)kCVPixelBufferWidthKey: @(width), (id)kCVPixelBufferHeightKey: @(height),
            (id)kCVPixelBufferIOSurfacePropertiesKey: @{}
        };
        CVPixelBufferPoolRef pool = NULL;
        CVReturn result = CVPixelBufferPoolCreate(NULL, NULL, (__bridge CFDictionaryRef)attrs, &pool);
        if (result) return result;
        ScreenMovie *movie = [ScreenMovie new];
        movie.pool = pool;
        movie.writer = writer;
        movie.input = input;
        if (![writer startWriting]) return failure(writer);
        [writer startSessionAtSourceTime:kCMTimeZero];
        *out = (__bridge_retained void *)movie;
        return 0;
    }
}

static OSStatus makeSample(ScreenMovie *movie, CVPixelBufferRef pixels,
                           const uint8_t *rgba, int64_t start, int64_t duration,
                           CMSampleBufferRef *sample) {
    CVReturn result = CVPixelBufferLockBaseAddress(pixels, 0);
    if (result) return result;
    uint8_t *base = CVPixelBufferGetBaseAddress(pixels);
    size_t stride = CVPixelBufferGetBytesPerRow(pixels);
    size_t width = CVPixelBufferGetWidth(pixels);
    for (size_t y = 0; y < CVPixelBufferGetHeight(pixels); y++) {
        uint8_t *row = base + y * stride;
        for (size_t x = 0; x < width; x++, rgba += 4, row += 4) {
            row[0] = rgba[2];
            row[1] = rgba[1];
            row[2] = rgba[0];
            row[3] = 255;
        }
    }
    CVPixelBufferUnlockBaseAddress(pixels, 0);
    if (!movie.format) {
        CMVideoFormatDescriptionRef format = NULL;
        OSStatus status = CMVideoFormatDescriptionCreateForImageBuffer(NULL, pixels, &format);
        if (status) return status;
        movie.format = format;
    }
    // 마지막 정지 화면의 길이까지 명시한다.
    CMSampleTimingInfo timing = {CMTimeMake(duration, 10000000),
                                 CMTimeMake(start, 10000000), kCMTimeInvalid};
    return CMSampleBufferCreateReadyWithImageBuffer(NULL, pixels, movie.format, &timing, sample);
}

int32_t movie_append(void *handle, const uint8_t *rgba, int64_t start, int64_t duration) {
    @autoreleasepool {
        ScreenMovie *movie = (__bridge ScreenMovie *)handle;
        double deadline = NSProcessInfo.processInfo.systemUptime + 5;
        while (!movie.input.readyForMoreMediaData) {
            if (movie.writer.status != AVAssetWriterStatusWriting) return failure(movie.writer);
            if (NSProcessInfo.processInfo.systemUptime >= deadline) return -4;
            [NSThread sleepForTimeInterval:0.002];
        }
        CVPixelBufferRef pixels = NULL;
        CVReturn result = CVPixelBufferPoolCreatePixelBuffer(NULL, movie.pool, &pixels);
        if (result) return result;
        CMSampleBufferRef sample = NULL;
        OSStatus status = makeSample(movie, pixels, rgba, start, duration, &sample);
        CVPixelBufferRelease(pixels);
        if (status) return status;
        BOOL accepted = [movie.input appendSampleBuffer:sample];
        CFRelease(sample);
        return accepted ? 0 : failure(movie.writer);
    }
}

int32_t movie_finish(void *handle) {
    @autoreleasepool {
        ScreenMovie *movie = (__bridge ScreenMovie *)handle;
        [movie.input markAsFinished];
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        [movie.writer finishWritingWithCompletionHandler:^{ dispatch_semaphore_signal(done); }];
        if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 30 * NSEC_PER_SEC))) return -5;
        return movie.writer.status == AVAssetWriterStatusCompleted ? 0 : failure(movie.writer);
    }
}

void movie_destroy(void *handle) {
    @autoreleasepool {
        ScreenMovie *movie = (__bridge_transfer ScreenMovie *)handle;
        if (movie.writer.status == AVAssetWriterStatusWriting) [movie.writer cancelWriting];
    }
}
