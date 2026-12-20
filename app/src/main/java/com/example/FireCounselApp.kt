package com.example

import android.app.Application
import com.example.data.PreferencesStore
import com.example.data.db.AppDatabase

class FireCounselApp : Application() {
    val database: AppDatabase by lazy { AppDatabase.getInstance(this) }
    val preferencesStore: PreferencesStore by lazy { PreferencesStore(this) }
}
