package br.com.loteriasupersena.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import org.json.JSONObject

/**
 * Renderizador exclusivo do Título de Capitalização Pix Prêmio.
 * O QR Code é de consulta/autenticação do título, nunca uma cobrança Pix.
 */
object PixPremioTitleBitmapGenerator {
    private const val WIDTH = 384
    private const val QR_SIZE = 220
    private const val SIDE = 18f

    fun fromJson(json: String): Bitmap {
        require(json.isNotBlank() && json.length <= 10_000) { "Dados do título inválidos." }
        val data = JSONObject(json)
        val group = data.optString("groupNumber")
        val lucky = data.optString("luckyNumber")
        val payload = data.optString("qrPayload")
        require(group.matches(Regex("[0-9]{1,12}"))) { "Número do grupo inválido." }
        require(lucky.matches(Regex("[0-9]{1,12}"))) { "Número da sorte inválido." }
        require(payload.startsWith("https://") && payload.length <= 2_000) {
            "Endereço de consulta do título inválido."
        }

        val matrix = QRCodeWriter().encode(
            payload,
            BarcodeFormat.QR_CODE,
            QR_SIZE,
            QR_SIZE,
            mapOf(EncodeHintType.MARGIN to 1, EncodeHintType.ERROR_CORRECTION to com.google.zxing.qrcode.decoder.ErrorCorrectionLevel.M)
        )
        val qr = Bitmap.createBitmap(QR_SIZE, QR_SIZE, Bitmap.Config.ARGB_8888)
        val row = IntArray(QR_SIZE)
        for (y in 0 until QR_SIZE) {
            for (x in 0 until QR_SIZE) row[x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
            qr.setPixels(row, 0, QR_SIZE, 0, y, WIDTH.coerceAtMost(QR_SIZE), 1)
        }

        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textAlign = Paint.Align.CENTER
            typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.BOLD)
        }
        val height = 560
        val bitmap = Bitmap.createBitmap(WIDTH, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        val border = Paint().apply {
            color = Color.BLACK
            style = Paint.Style.STROKE
            strokeWidth = 3f
            isAntiAlias = false
        }
        canvas.drawRoundRect(RectF(5f, 5f, WIDTH - 5f, height - 5f), 18f, 18f, border)

        paint.textSize = 32f
        canvas.drawText("PIX PRÊMIO", WIDTH / 2f, 52f, paint)
        paint.textSize = 22f
        canvas.drawText("TÍTULO DE CAPITALIZAÇÃO", WIDTH / 2f, 86f, paint)

        val label = Paint(paint).apply { textSize = 18f }
        canvas.drawText("Nº DO GRUPO", WIDTH / 2f, 126f, label)
        paint.textSize = 28f
        canvas.drawText(group, WIDTH / 2f, 158f, paint)
        canvas.drawText("Nº DA SORTE", WIDTH / 2f, 198f, label)
        paint.textSize = 32f
        canvas.drawText(lucky, WIDTH / 2f, 234f, paint)

        canvas.drawBitmap(qr, (WIDTH - QR_SIZE) / 2f, 250f, Paint().apply {
            isAntiAlias = false
            isFilterBitmap = false
        })
        qr.recycle()

        val footer = Paint(paint).apply { textSize = 15f }
        canvas.drawText("Consulte e autentique seu título pelo QR Code.", WIDTH / 2f, 496f, footer)
        canvas.drawText("APE — Assessoria de Promoção e Eventos", WIDTH / 2f, 526f, footer)

        val pixels = IntArray(WIDTH)
        for (y in 0 until bitmap.height) {
            bitmap.getPixels(pixels, 0, WIDTH, 0, y, WIDTH, 1)
            for (x in pixels.indices) pixels[x] = if (pixels[x] == Color.WHITE) Color.WHITE else Color.BLACK
            bitmap.setPixels(pixels, 0, WIDTH, 0, y, WIDTH, 1)
        }
        return bitmap
    }
}
