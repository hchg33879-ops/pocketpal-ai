# react-native-fs (dr.pogodin) read() truncates `position` to a 32-bit int and
# assumes skip() skips everything, so files past 2 GB cannot be read by offset.
# This patch makes read() use 64-bit offsets, loop skip(), and survive EOF.
import sys
p = 'node_modules/@dr.pogodin/react-native-fs/android/src/main/java/com/drpogodin/reactnativefs/ReactNativeFsModule.kt'
s = open(p).read()
old_skip = "inputStream.skip(position.toInt().toLong())"
new_skip = ("var toSkip = position.toLong()\n"
            "                while (toSkip > 0) {\n"
            "                    val skipped = inputStream.skip(toSkip)\n"
            "                    if (skipped <= 0) break\n"
            "                    toSkip -= skipped\n"
            "                }")
if old_skip not in s:
    sys.exit('skip line not found')
s = s.replace(old_skip, new_skip)
old_enc = "val base64Content = Base64.encodeToString(buffer, 0, bytesRead, Base64.NO_WRAP)"
new_enc = "val base64Content = if (bytesRead <= 0) \"\" else Base64.encodeToString(buffer, 0, bytesRead, Base64.NO_WRAP)"
if old_enc not in s:
    sys.exit('encode line not found')
s = s.replace(old_enc, new_enc)
old_buf = "val buffer = ByteArray(1024 * 10) // 10 KB Buffer"
if old_buf in s:
    s = s.replace(old_buf, "val buffer = ByteArray(1024 * 1024) // 1 MB buffer, hashing a 20 GB model is 100x fewer reads")
open(p, 'w').write(s)
print('patched')
