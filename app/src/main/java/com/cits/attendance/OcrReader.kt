package com.cits.attendance

import android.content.Context
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

/** On-device OCR: screenshot -> plain text, using ML Kit (works offline). */
class OcrReader {

    private val recognizer by lazy {
        TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    }

    fun recognize(context: Context, uri: Uri, onDone: (String?, String?) -> Unit) {
        try {
            val image = InputImage.fromFilePath(context, uri)
            recognizer.process(image)
                .addOnSuccessListener { result -> onDone(result.text, null) }
                .addOnFailureListener { e -> onDone(null, e.message ?: "OCR fail") }
        } catch (e: Exception) {
            onDone(null, e.message ?: "Image padhi nahi ja saki")
        }
    }
}
