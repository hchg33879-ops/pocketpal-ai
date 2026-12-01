package com.pocketpal

import android.content.ContentValues
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.pocketpal.specs.NativeSaveToDownloadsSpec
import java.io.File

/**
 * Saves generated code artifacts into the public Downloads/PocketPal folder.
 *
 * Android 10+ blocks plain file writes to public Downloads, so the file is
 * created through MediaStore with RELATIVE_PATH. That needs no permission and
 * the file shows up in any file manager straight away.
 */
@ReactModule(name = NativeSaveToDownloadsSpec.NAME)
class SaveToDownloadsModule(reactContext: ReactApplicationContext) :
    NativeSaveToDownloadsSpec(reactContext) {

  override fun saveToDownloads(
      fileName: String,
      mimeType: String,
      content: String,
      promise: Promise,
  ) {
    try {
      val bytes = content.toByteArray(Charsets.UTF_8)
      val safeName = sanitize(fileName)
      val path =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            writeWithMediaStore(safeName, mimeType, bytes)
          } else {
            writeToPublicDir(safeName, bytes)
          }
      promise.resolve(path)
    } catch (e: Exception) {
      promise.reject("save_failed", e.message ?: "Could not save the file", e)
    }
  }

  private fun sanitize(name: String): String {
    val cleaned =
        name.map { c -> if (c.isLetterOrDigit() || c == '.' || c == '-' || c == '_') c else '_' }
            .joinToString("")
            .trim('_', '.')
    return if (cleaned.isBlank()) "artifact.txt" else cleaned
  }

  private fun writeWithMediaStore(fileName: String, mimeType: String, bytes: ByteArray): String {
    val resolver = reactApplicationContext.contentResolver
    val values =
        ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, fileName)
          put(MediaStore.Downloads.MIME_TYPE, mimeType)
          put(
              MediaStore.Downloads.RELATIVE_PATH,
              "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER",
          )
          put(MediaStore.Downloads.IS_PENDING, 1)
        }
    val uri =
        resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IllegalStateException("Could not create the file in Downloads")
    try {
      val stream =
          resolver.openOutputStream(uri)
              ?: throw IllegalStateException("Could not open the new file for writing")
      stream.use { out ->
        out.write(bytes)
        out.flush()
      }
    } catch (e: Exception) {
      // Leave nothing half-written behind.
      resolver.delete(uri, null, null)
      throw e
    }
    val done = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
    resolver.update(uri, done, null, null)
    return "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER/$fileName"
  }

  private fun writeToPublicDir(fileName: String, bytes: ByteArray): String {
    val dir =
        File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER)
    if (!dir.exists() && !dir.mkdirs()) {
      throw IllegalStateException("Could not create the $FOLDER folder in Downloads")
    }
    val file = File(dir, fileName)
    file.writeBytes(bytes)
    return file.absolutePath
  }

  companion object {
    private const val FOLDER = "PocketPal"
  }
}
