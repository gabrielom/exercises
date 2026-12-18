package exercises.core

/**
 * What a device is called in the list of synced devices, guessed from what
 * its browser says about itself. This is `guessDeviceName` of the classic
 * app's js/store.js, test for test and in the same order, so that a device
 * keeps its name when it moves from the classic app to the rewrite.
 */
object DeviceNames {
    /**
     * @param userAgent the browser's user agent text
     * @param maxTouchPoints how many touches the screen tells apart. An iPad
     *   says it is a Mac, and only this number gives it away.
     */
    fun guess(userAgent: String, maxTouchPoints: Int): String = when {
        "iPad" in userAgent || ("Macintosh" in userAgent && maxTouchPoints > 1) -> "iPad"
        "iPhone" in userAgent || "iPod" in userAgent -> "iPhone"
        "Android" in userAgent -> if ("Mobile" in userAgent) "Android phone" else "Android tablet"
        "Macintosh" in userAgent || "Mac OS X" in userAgent -> "Mac"
        "Windows" in userAgent -> "Windows PC"
        "Linux" in userAgent || "X11" in userAgent -> "Linux"
        else -> "This device"
    }
}
