package app.traceroutine.widget

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.util.DisplayMetrics
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The pictures of the widget (TR-91). A widget is drawn by the home screen from a short list of views, none of which
 * is a shape, so the days and the checks are pictures made here, at the screen's own density, as ../README.md says
 * ("What is drawn"). Sizes are in pixels; `d` is how many of them a point is.
 */
internal class Pictures(private val screen: DisplayMetrics) {
  private val d = screen.density
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)

  private fun picture(width: Int, height: Int, strength: Float, draw: (Canvas) -> Unit): Bitmap {
    val bitmap = Bitmap.createBitmap(screen, max(1, width), max(1, height), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    // Fainter as a whole, so that a line over a fill does not show through it.
    if (strength < 1f) canvas.saveLayerAlpha(null, (strength * 255).toInt())
    draw(canvas)
    if (strength < 1f) canvas.restore()
    return bitmap
  }

  private fun fill(colour: Int): Paint = paint.apply {
    style = Paint.Style.FILL
    pathEffect = null
    color = colour
  }

  private fun line(colour: Int, width: Float, dashed: Boolean = false): Paint = paint.apply {
    style = Paint.Style.STROKE
    strokeWidth = width
    strokeCap = Paint.Cap.BUTT
    strokeJoin = Paint.Join.MITER
    // The minimum's dashed line in the outlined style: 2 points drawn, 2 left out.
    pathEffect = if (dashed) DashPathEffect(floatArrayOf(2 * d, 2 * d), 0f) else null
    color = colour
  }

  /**
   * Rows of days, a cell each: `cells` gives a row's state letters. The cells are `side` across and `gap` apart, the
   * rows `rowGap` apart, with `margin` left empty round it all. The cell at `today` carries the ring, `ring` wide, at
   * the cell's own frame, and is itself drawn inside it, smaller by the ring and half a point on each side: a ring
   * over the cell's own line would make a day with only a line (the outlined style's minimum) look like a day with
   * nothing.
   */
  fun days(theme: Theme, rows: List<Row>, cells: (Row) -> String, today: Int, side: Int, gap: Int, rowGap: Int, margin: Int, ring: Float, strength: Float): Bitmap {
    val count = rows.maxOfOrNull { cells(it).length } ?: 0
    return picture(count * side + (count - 1) * gap + 2 * margin, rows.size * side + (rows.size - 1) * rowGap + 2 * margin, strength) { canvas ->
      rows.forEachIndexed { r, row ->
        val looks = theme.hues[row.hue].orEmpty()
        cells(row).forEachIndexed { i, state ->
          val x = (margin + i * (side + gap)).toFloat()
          val y = (margin + r * (side + rowGap)).toFloat()
          val look = looks[state]
          // Whole pixels, so today's cell is as sharp as the others.
          val inset = if (i == today) ring + max(1f, (0.5f * d).roundToInt().toFloat()) else 0f
          if (look != null && side > 2 * inset) cell(canvas, look, x + inset, y + inset, side - 2 * inset, look.round)
          if (i == today) {
            val box = RectF(x + ring / 2, y + ring / 2, x + side - ring / 2, y + side - ring / 2)
            val radius = max(0f, radius(side.toFloat(), look?.round == true) - ring / 2)
            canvas.drawRoundRect(box, radius, radius, line(theme.ring, ring))
          }
        }
      }
    }
  }

  /**
   * A row's check, `size` across: `state`, its day's, in a circle, in the row's own colour. A day to do is a ring, a
   * day done the colour with a tick on it, the minimum the ring with its lower half filled; a skipped day and any
   * other are their own looks, as circles.
   */
  fun check(theme: Theme, row: Row, state: Char, size: Int, strength: Float): Bitmap = picture(size, size, strength) { canvas ->
    val s = size.toFloat()
    val ink = theme.inks[row.hue] ?: theme.text
    val ring = 1.5f * d
    when (state) {
      'd' -> {
        canvas.drawCircle(s / 2, s / 2, s / 2, fill(ink))
        val tick = Path().apply {
          moveTo(0.29f * s, 0.53f * s)
          lineTo(0.44f * s, 0.67f * s)
          lineTo(0.72f * s, 0.36f * s)
        }
        canvas.drawPath(tick, line(theme.onHue, max(ring, 0.1f * s)).apply {
          strokeCap = Paint.Cap.ROUND
          strokeJoin = Paint.Join.ROUND
        })
      }
      'm', 'p', 'a' -> {
        if (state == 'm') canvas.drawArc(RectF(0f, 0f, s, s), 0f, 180f, false, fill(ink))
        canvas.drawCircle(s / 2, s / 2, s / 2 - ring / 2, line(ink, ring))
      }
      else -> theme.hues[row.hue]?.get(if (state == 's') 's' else '-')?.let { cell(canvas, it, 0f, 0f, s, true) }
    }
  }

  private fun radius(s: Float, circle: Boolean) = if (circle) s / 2 else max(1.5f * d, 0.3f * s)

  /** One day's cell, `s` a side, as its look says: the fill, the minimum's lower half, the line inside it, a skipped day's dash, a paused day's bars. */
  private fun cell(canvas: Canvas, look: Look, x: Float, y: Float, s: Float, circle: Boolean) {
    val r = radius(s, circle)
    val box = RectF(x, y, x + s, y + s)
    if (look.fill != 0) canvas.drawRoundRect(box, r, r, fill(look.fill))
    if (look.half != 0) {
      val half = Path().apply { addRoundRect(box, r, r, Path.Direction.CW) }
      // From a whole pixel down, so the half's upper edge is sharp.
      half.op(Path().apply { addRect(x, (y + s / 2).roundToInt().toFloat(), x + s, y + s, Path.Direction.CW) }, Path.Op.INTERSECT)
      canvas.drawPath(half, fill(look.half))
    }
    if (look.line != 0) {
      // Never more than a fifth of the cell: the month's are small, and a wider line would close one.
      val w = min(look.width * d, s / 5)
      box.inset(w / 2, w / 2)
      canvas.drawRoundRect(box, max(0f, r - w / 2), max(0f, r - w / 2), line(look.line, w, look.dashed))
    }
    val cx = x + s / 2
    val cy = y + s / 2
    val thin = d // a point
    if (look.dash != 0) canvas.drawRoundRect(RectF(x + s / 4, cy - thin / 2, x + 3 * s / 4, cy + thin / 2), thin / 2, thin / 2, fill(look.dash))
    if (look.bars != 0) {
      for (left in floatArrayOf(cx - s / 10 - thin, cx + s / 10)) {
        canvas.drawRoundRect(RectF(left, cy - s / 4, left + thin, cy + s / 4), thin / 2, thin / 2, fill(look.bars))
      }
    }
  }
}
