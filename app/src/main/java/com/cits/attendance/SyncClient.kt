package com.cits.attendance

import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

/** Minimal HTTP client (no extra libraries) used for cloud sync and portal import. */
object SyncClient {

    data class HttpResult(val code: Int, val body: String)

    fun post(url: String, token: String, json: String): HttpResult = call(url, token, "POST", json)

    fun get(url: String, token: String): HttpResult = call(url, token, "GET", null)

    private fun call(rawUrl: String, token: String, method: String, body: String?): HttpResult {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(rawUrl)
            conn = (url.openConnection() as HttpURLConnection)
            conn.requestMethod = method
            conn.connectTimeout = 20000
            conn.readTimeout = 30000
            conn.setRequestProperty("Accept", "application/json")
            if (token.isNotBlank()) conn.setRequestProperty("X-Auth-Token", token)
            if (body != null) {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                OutputStreamWriter(conn.outputStream, "UTF-8").use { it.write(body) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.let {
                BufferedReader(InputStreamReader(it, "UTF-8")).use { r -> r.readText() }
            } ?: ""
            HttpResult(code, text)
        } catch (e: Exception) {
            HttpResult(-1, e.message ?: e.javaClass.simpleName)
        } finally {
            conn?.disconnect()
        }
    }
}
