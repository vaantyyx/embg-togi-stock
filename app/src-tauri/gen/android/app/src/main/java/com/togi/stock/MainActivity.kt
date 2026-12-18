package com.togi.stock

import android.graphics.Color
import android.os.Bundle
import android.view.View
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Barres système claires (icônes sombres) sur le fond de l'application.
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.light(Color.parseColor("#F1F5F4"), Color.parseColor("#F1F5F4")),
      navigationBarStyle = SystemBarStyle.light(Color.WHITE, Color.WHITE)
    )
    super.onCreate(savedInstanceState)
    // Android 15 dessine sous la barre d'état et la barre de gestes :
    // on réserve leur place pour que l'interface ne passe pas dessous.
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { v, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
      WindowInsetsCompat.CONSUMED
    }
  }
}
