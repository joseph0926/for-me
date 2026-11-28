package dev.forme.gallery.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class PhotoFactsTest {
    @Test
    fun `셔터는 1초 미만이면 분수, 그 이상이면 초로 쓴다`() {
        assertEquals("1/120", ExposureLabels.shutter(1 / 120.0))
        assertEquals("1/4000", ExposureLabels.shutter(0.00025))
        assertEquals("2s", ExposureLabels.shutter(2.0))
        assertEquals("1.5s", ExposureLabels.shutter(1.5))
    }

    @Test
    fun `노출 보정은 부호와 한 자리 소수로 쓴다`() {
        assertEquals("+0.3 ev", ExposureLabels.bias(0.333))
        assertEquals("0 ev", ExposureLabels.bias(0.0))
        assertEquals("-1 ev", ExposureLabels.bias(-1.0))
    }

    @Test
    fun `조리개와 초점 거리는 끝의 0을 뺀다`() {
        assertEquals("f/1.8", ExposureLabels.aperture(1.8))
        assertEquals("f/2", ExposureLabels.aperture(2.0))
        assertEquals("24 mm", ExposureLabels.focal(24.0))
        assertEquals("6.7 mm", ExposureLabels.focal(6.7))
    }

    @Test
    fun `화소는 백만 단위로 반올림하고 백만 미만이면 한 자리 소수다`() {
        assertEquals("12MP", ExposureLabels.megapixels(4000, 3000))
        assertEquals("0.3MP", ExposureLabels.megapixels(640, 480))
    }

    @Test
    fun `촬영 기기는 모델 이름에 제조사가 있으면 한 번만 쓴다`() {
        assertEquals("samsung SM-S931N", PhotoExif(make = "samsung", model = "SM-S931N").camera)
        assertEquals("Google Pixel 8", PhotoExif(make = "Google", model = "Pixel 8").camera)
        assertEquals("samsung SM-S931N", PhotoExif(make = "samsung", model = "samsung SM-S931N").camera)
        assertEquals("Samsung Galaxy S25", PhotoExif(make = "samsung", model = "Samsung Galaxy S25").camera)
        assertEquals("Apple", PhotoExif(make = "Apple").camera)
        assertNull(PhotoExif().camera)
    }

    @Test
    fun `파일 크기는 1MB 미만이면 KB, 그 이상이면 한 자리 소수 MB다`() {
        assertEquals("0KB", Labels.fileSize(0))
        assertEquals("580KB", Labels.fileSize(579_600))
        assertEquals("1.0MB", Labels.fileSize(1_000_000))
        assertEquals("2.3MB", Labels.fileSize(2_345_678))
    }

    @Test
    fun `형식 배지는 흔한 형식을 익숙한 이름으로 쓰고 모르면 확장자를 쓴다`() {
        assertEquals("JPEG", Labels.formatName("image/jpeg", "a.jpg"))
        assertEquals("HEIF", Labels.formatName("image/heic", "a.heic"))
        assertEquals("MP4", Labels.formatName("video/mp4", "a.mp4"))
        assertEquals("MOV", Labels.formatName("video/quicktime", "a.mov"))
        assertEquals("DNG", Labels.formatName("", "raw.dng"))
    }

    @Test
    fun `사진 정보의 날짜는 올해여도 연도와 요일을 쓴다`() {
        assertEquals("2026년 11월 28일 토요일", Labels(LocalDate.of(2026, 11, 28)).fullDay(LocalDate.of(2026, 11, 28)))
    }
}
