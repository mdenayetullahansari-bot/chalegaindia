package expo.modules.networkrecovery

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.util.Log
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

/*
 * Why this exists
 *
 * React Native's fetch on Android runs on OkHttp with no read timeout, and
 * talks to Supabase over one shared HTTP/2 connection. When mobile data
 * switches networks, that connection is left bound to the old network: it
 * never errors, it just never answers. Cancelling a request (our 30 s
 * AbortController timeout) only cancels the HTTP/2 stream, so the dead
 * connection stays in the pool and every later request is sent down it too,
 * until the app is force-stopped.
 *
 * This package changes only how that HTTP client is built:
 *  - an HTTP/2 ping every PING_INTERVAL_S seconds; if a ping goes unanswered
 *    OkHttp closes the connection, failing its requests, and the next request
 *    opens a fresh connection on the current network;
 *  - when Android's default network changes or is lost, idle pooled
 *    connections are dropped at once so the next request starts fresh.
 *
 * Everything else (cookie jar, 10 MB HTTP cache, no default timeouts) is the
 * same as React Native's own client. Nothing here retries a request.
 */
class NetworkRecoveryPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context?): List<ApplicationLifecycleListener> {
    return listOf(
      object : ApplicationLifecycleListener {
        override fun onCreate(application: Application) {
          install(application.applicationContext)
        }
      }
    )
  }

  private companion object {
    const val TAG = "NetworkRecovery"
    const val PING_INTERVAL_S = 15L

    /** One pool for every client the factory builds, so it can be cleared in one place. */
    val sharedPool = ConnectionPool()

    @Volatile var installed = false
    @Volatile var lastNetwork: Network? = null

    fun install(appContext: Context) {
      if (installed) return
      installed = true

      OkHttpClientProvider.setOkHttpClientFactory(object : OkHttpClientFactory {
        override fun createNewNetworkModuleClient(): OkHttpClient {
          // createClientBuilder does not consult the factory, so this does not recurse.
          return OkHttpClientProvider.createClientBuilder(appContext)
            .connectionPool(sharedPool)
            .pingInterval(PING_INTERVAL_S, TimeUnit.SECONDS)
            .build()
        }
      })

      watchNetworkChanges(appContext)
    }

    fun watchNetworkChanges(appContext: Context) {
      try {
        val connectivity =
          appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        connectivity.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
          override fun onAvailable(network: Network) {
            val previous = lastNetwork
            lastNetwork = network
            // The first callback only reports the network we started on.
            if (previous != null && previous != network) {
              Log.i(TAG, "Default network changed; dropping idle HTTP connections")
              sharedPool.evictAll()
            }
          }

          override fun onLost(network: Network) {
            if (network == lastNetwork) {
              Log.i(TAG, "Default network lost; dropping idle HTTP connections")
              sharedPool.evictAll()
            }
          }
        })
      } catch (e: Exception) {
        // For example a missing ACCESS_NETWORK_STATE permission. The ping still protects us.
        Log.w(TAG, "Could not watch network changes", e)
      }
    }
  }
}
