package br.com.meuvalepix.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import org.json.JSONObject

/**
 * Renderizador exclusivo do Título de Capitalização Super Sena.
 *
 * Contrato de entrada:
 * - luckyNumber: número da sorte com exatamente seis algarismos, inclusive zeros à esquerda.
 * - qrPayload: URL HTTPS de consulta/autenticação do título.
 *
 * O Super Sena não utiliza grupo: este modelo não recebe nem imprime groupNumber.
 */
object SuperSenaReceiptBitmapGenerator {
    private const val WIDTH = 384
    private const val QR_SIZE = 220
    private const val HEIGHT = 560

    fun fromJson(json: String): Bitmap {
        require(json.isNotBlank() && json.length <= 10_000) {
            "Dados do Título de Capitalização inválidos."
        }

        val data = JSONObject(json)
        val luckyNumber = data.optString("luckyNumber")
        val qrPayload = data.optString("qrPayload")

        require(luckyNumber.matches(Regex("[0-9]{6}"))) {
            "O número da sorte do Super Sena deve conter exatamente seis algarismos."
        }
        require(qrPayload.startsWith("https://") && qrPayload.length <= 2_000) {
            "Endereço de consulta do título inválido."
        }

        val matrix = QRCodeWriter().encode(
            qrPayload,
            BarcodeFormat.QR_CODE,
            QR_SIZE,
            QR_SIZE,
            mapOf(
                EncodeHintType.MARGIN to 1,
                EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M
            )
        )
        val qr = Bitmap.createBitmap(QR_SIZE, QR_SIZE, Bitmap.Config.ARGB_8888)
        val row = IntArray(QR_SIZE)
        for (y in 0 until QR_SIZE) {
            for (x in 0 until QR_SIZE) {
                row[x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
            }
            qr.setPixels(row, 0, QR_SIZE, 0, y, QR_SIZE, 1)
        }

        val bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)

        val border = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            style = Paint.Style.STROKE
            strokeWidth = 3f
        }
        canvas.drawRoundRect(
            RectF(5f, 5f, WIDTH - 5f, HEIGHT - 5f),
            18f,
            18f,
            border
        )

        val heading = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
        }

        heading.textSize = 32f
        canvas.drawText("SUPER SENA", WIDTH / 2f, 52f, heading)

        heading.textSize = 22f
        canvas.drawText("TÍTULO DE CAPITALIZAÇÃO", WIDTH / 2f, 86f, heading)

        val label = Paint(heading).apply { textSize = 18f }
        canvas.drawText("Nº DA SORTE", WIDTH / 2f, 139f, label)

        heading.textSize = 36f
        canvas.drawText(luckyNumber, WIDTH / 2f, 184f, heading)

        canvas.drawBitmap(
            qr,
            (WIDTH - QR_SIZE) / 2f,
            218f,
            Paint().apply {
                isAntiAlias = false
                isFilterBitmap = false
            }
        )
        qr.recycle()

        val footer = Paint(heading).apply { textSize = 15f }
        canvas.drawText(
            "Consulte e autentique seu título pelo QR Code.",
            WIDTH / 2f,
            476f,
            footer
        )
        canvas.drawText(
            "APE — Assessoria de Promoção e Eventos",
            WIDTH / 2f,
            516f,
            footer
        )

        // Somente branco puro e preto puro chegam ao protocolo ESC/POS.
        val pixels = IntArray(WIDTH)
        for (y in 0 until bitmap.height) {
            bitmap.getPixels(pixels, 0, WIDTH, 0, y, WIDTH, 1)
            for (x in pixels.indices) {
                pixels[x] = if (pixels[x] == Color.WHITE) Color.WHITE else Color.BLACK
            }
            bitmap.setPixels(pixels, 0, WIDTH, 0, y, WIDTH, 1)
        }

        return bitmap
    }
}
