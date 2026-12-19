package dev.forme.video.data

/** 이름의 연속된 숫자는 한 덩어리로 비교한다. 정수로 변환하지 않아 긴 번호도 같은 규칙을 따른다. */
internal val videoNameOrder = Comparator<String> { left, right ->
    var i = 0
    var j = 0
    while (i < left.length && j < right.length) {
        if (left[i] in '0'..'9' && right[j] in '0'..'9') {
            val a = left.numberAt(i)
            val b = right.numberAt(j)
            i += a.length
            j += b.length
            val x = a.trimStart('0')
            val y = b.trimStart('0')
            if (x.length != y.length) return@Comparator x.length.compareTo(y.length)
            if (x != y) return@Comparator x.compareTo(y)
        } else {
            val difference = left[i].uppercaseChar().lowercaseChar().compareTo(right[j].uppercaseChar().lowercaseChar())
            if (difference != 0) return@Comparator difference
            i++
            j++
        }
    }
    (left.length - i).compareTo(right.length - j)
}

private fun String.numberAt(start: Int): String {
    var end = start
    while (end < length && this[end] in '0'..'9') end++
    return substring(start, end)
}
