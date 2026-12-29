package dev.forme.music.data

import java.nio.ByteBuffer
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class Mp3LengthTest {
    @get:Rule val folder = TemporaryFolder()

    private fun inspect(data: ByteArray): Boolean {
        val file = folder.newFile()
        file.writeBytes(data)
        return file.inputStream().use { isShortMp3(it.channel) }
    }

    private fun sample(name: String) =
        requireNotNull(javaClass.classLoader?.getResourceAsStream(name)).use { it.readBytes() }

    @Test fun realMonoFrames() {
        assertFalse(inspect(sample("sine-10s-vbr.mp3")))
        assertTrue(inspect(sample("sine-10s-vbr-truncated.mp3")))
    }

    // MPEG 1, 128 kbps, 스테레오. 앞에 128바이트짜리 표지가 있는 태그를 붙인다.
    private fun mp3(bytes: Int, marker: String = "Xing", flags: Int = 3): ByteArray {
        val tag = byteArrayOf(73, 68, 51, 4, 0, 0, 0, 0, 1, 0) + ByteArray(128)
        val audio = ByteBuffer.allocate(bytes)
        audio.putInt(0xfffb9000.toInt())
        audio.position(36)
        audio.put(marker.toByteArray()).putInt(flags)
        if (flags and 1 != 0) audio.putInt(24)
        audio.putInt(10000)
        return tag + audio.array()
    }

    @Test fun warnOnlyAboveThreePercent() {
        assertFalse(inspect(mp3(10000)))
        assertFalse(inspect(mp3(9700)))
        assertTrue(inspect(mp3(9699)))
        assertTrue(inspect(mp3(9699, "Info", 2)))
        assertFalse(inspect(mp3(11000)))
    }

    @Test fun noGuessForUnknownSizesOrMalformedData() {
        assertFalse(inspect(mp3(8000, flags = 1)))
        assertFalse(inspect(mp3(8000, marker = "NONE")))
        assertFalse(inspect(mp3(8000).apply { this[6] = -1 }))
        assertFalse(inspect(mp3(8000).copyOf(190)))
        assertFalse(inspect(ByteArray(0)))
    }
}
