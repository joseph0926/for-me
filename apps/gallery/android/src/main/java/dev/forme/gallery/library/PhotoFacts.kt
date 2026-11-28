package dev.forme.gallery.library

import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/**
 * 사진 정보의 촬영 기기와 노출 값(EXIF). 값이 없으면 null이고 그 칸은 비운다.
 * 읽기는 ui/InfoPanel.kt가 ExifInterface로 하고, 이 파일은 Android 없이 검사할 수 있게 표기만 맡는다.
 */
data class PhotoExif(
    val make: String? = null,
    val model: String? = null,
    val focalLengthMm: Double? = null,
    val aperture: Double? = null,
    val iso: Int? = null,
    val exposureSeconds: Double? = null,
    val exposureBias: Double? = null,
) {
    val hasExposure: Boolean get() = focalLengthMm != null || aperture != null || iso != null || exposureSeconds != null

    /** "samsung SM-S931N"처럼 모델 이름에 제조사가 이미 들어 있으면 한 번만 쓴다. */
    val camera: String?
        get() {
            val m = model?.trim().orEmpty()
            val maker = make?.trim().orEmpty()
            return when {
                m.isEmpty() -> maker.ifEmpty { null }
                maker.isEmpty() || m.lowercase(Locale.ROOT).startsWith(maker.lowercase(Locale.ROOT)) -> m
                else -> "$maker $m"
            }
        }
}

object ExposureLabels {
    /** "24 mm" */
    fun focal(mm: Double): String = "${trimmed(mm)} mm"

    /** "f/1.8" */
    fun aperture(f: Double): String = "f/${trimmed(f)}"

    /** 1초 미만은 "1/120", 그 이상은 "2s", "1.5s" */
    fun shutter(seconds: Double): String =
        if (seconds >= 1) "${trimmed(seconds)}s" else "1/${(1 / seconds).roundToLong()}"

    /** "+0.3 ev", "0 ev", "-1 ev". 소수 한 자리까지 */
    fun bias(ev: Double): String {
        val rounded = (ev * 10).roundToInt() / 10.0
        val sign = if (rounded > 0) "+" else ""
        return "$sign${trimmed(rounded)} ev"
    }

    /** "12MP". 1백만 화소 미만이면 "0.3MP"처럼 한 자리까지 */
    fun megapixels(width: Int, height: Int): String {
        val mp = width.toLong() * height / 1_000_000.0
        return if (mp >= 1) "${mp.roundToInt()}MP" else String.format(Locale.ROOT, "%.1fMP", mp)
    }

    /** 끝의 ".0"을 뺀 한 자리 소수 */
    private fun trimmed(value: Double): String {
        val one = (value * 10).roundToInt() / 10.0
        return if (abs(one - one.roundToInt()) < 1e-9) one.roundToInt().toString() else String.format(Locale.ROOT, "%.1f", one)
    }
}
