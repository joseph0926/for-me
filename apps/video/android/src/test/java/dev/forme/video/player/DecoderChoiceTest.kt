package dev.forme.video.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DecoderChoiceTest {
    @Test fun h264UpTo1080pUsesCpu() {
        assertTrue(prefersCpuDecoding("video/avc", 1920, 1080))
        assertTrue(prefersCpuDecoding("video/avc", 1920, 1088))
        assertTrue(prefersCpuDecoding("video/avc", 640, 360))
    }

    @Test fun portraitVideoUsesTheSameLimit() {
        assertTrue(prefersCpuDecoding("video/avc", 1080, 1920))
        assertFalse(prefersCpuDecoding("video/avc", 1440, 2560))
    }

    @Test fun largerH264StaysOnHardware() {
        assertFalse(prefersCpuDecoding("video/avc", 3840, 2160))
        assertFalse(prefersCpuDecoding("video/avc", 2560, 1080))
        assertFalse(prefersCpuDecoding("video/avc", 1920, 1440))
    }

    @Test fun otherOrUnknownFormatsStayOnHardware() {
        assertFalse(prefersCpuDecoding("video/hevc", 1920, 1080))
        assertFalse(prefersCpuDecoding(null, 1920, 1080))
        assertFalse(prefersCpuDecoding("video/avc", 0, 0))
    }
}
