package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.AIMessage
import com.example.data.UserPreferences
import com.example.data.db.ConversationEntity
import com.example.data.db.DocumentEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcEmptyState
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AiScreen(
    activeDoc: DocumentEntity?,
    preferences: UserPreferences,
    conversations: List<ConversationEntity>,
    activeConversationId: String?,
    seedPrompt: String?,
    decodeMessages: (ConversationEntity) -> List<AIMessage>,
    onConsumeSeed: () -> Unit,
    onSelectConversation: (String?) -> Unit,
    onAsk: (String, DocumentEntity?) -> Unit,
    onDeleteConversation: (String) -> Unit,
    onToggleStrict: (Boolean) -> Unit,
    modifier: Modifier = Modifier
) {
    var input by remember { mutableStateOf("") }

    LaunchedEffect(seedPrompt) {
        if (!seedPrompt.isNullOrBlank()) {
            input = seedPrompt
            onConsumeSeed()
        }
    }

    val activeConv = remember(conversations, activeConversationId) {
        activeConversationId?.let { id -> conversations.firstOrNull { it.id == id } }
    }
    val messages = remember(activeConv) { activeConv?.let(decodeMessages).orEmpty() }

    Column(modifier = modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("GROUNDED AI", style = MaterialTheme.typography.labelMedium, color = EmberGlow)
                        FcBadge("Offline extractive", tone = "good")
                    }
                    Text("Ask your document", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
                    Text(
                        activeDoc?.let { "Grounded in \"${it.title}\"" } ?: "No document active — import or open one in Library.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Strict document-only mode", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                        Switch(checked = preferences.strictDocumentOnly, onCheckedChange = onToggleStrict)
                    }
                }
            }

            // Quick prompts
            item {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("Key points", "Main definitions", "Important dates", "Conclusions").forEach { prompt ->
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.clickable { onAsk(prompt, activeDoc) }
                        ) {
                            Text(prompt, style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp))
                        }
                    }
                    if (activeConv != null) {
                        OutlinedButton(onClick = { onSelectConversation(null) }, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
                            Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("New chat")
                        }
                    }
                }
            }

            if (messages.isEmpty()) {
                item {
                    FcCard {
                        FcEmptyState(
                            icon = Icons.Filled.AutoAwesome,
                            title = "Source-backed local Q&A",
                            hint = "Every answer cites exact [sN] excerpts from your active document. No external API keys or cloud calls are sent."
                        )
                    }
                }
                if (conversations.isNotEmpty()) {
                    item {
                        Text("Recent threads", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    items(conversations.take(5), key = { it.id }) { conv ->
                        FcCard(
                            onClick = { onSelectConversation(conv.id) },
                            contentPadding = PaddingValues(12.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(conv.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                IconButton(onClick = { onDeleteConversation(conv.id) }) {
                                    Icon(Icons.Filled.Delete, contentDescription = "Delete thread", modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            } else {
                items(messages, key = { it.id }) { msg ->
                    val isUser = msg.role == "user"
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = if (isUser) EmberPrimary.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, if (isUser) EmberPrimary.copy(alpha = 0.45f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(if (isUser) "You" else "Grounded Local Engine", style = MaterialTheme.typography.labelSmall, color = if (isUser) EmberGlow else MaterialTheme.colorScheme.onSurfaceVariant, fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.height(4.dp))
                            Text(msg.content, style = MaterialTheme.typography.bodyMedium)
                            if (msg.citations.isNotEmpty()) {
                                Spacer(Modifier.height(8.dp))
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    msg.citations.forEachIndexed { idx, c ->
                                        FcBadge("[s${idx + 1}] ${c.page?.let { "p.$it" } ?: c.chapter ?: "excerpt"}", tone = "ember")
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Composer
        Surface(
            color = MaterialTheme.colorScheme.surfaceContainer,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = input,
                    onValueChange = { input = it },
                    placeholder = { Text("Ask about this document…") },
                    maxLines = 3,
                    modifier = Modifier.weight(1f).testTag("ai_prompt_input")
                )
                IconButton(
                    onClick = {
                        if (input.isNotBlank()) {
                            onAsk(input, activeDoc)
                            input = ""
                        }
                    },
                    enabled = input.isNotBlank(),
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (input.isNotBlank()) EmberPrimary else MaterialTheme.colorScheme.surfaceVariant)
                        .testTag("ai_send_button")
                ) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send question", tint = if (input.isNotBlank()) androidx.compose.ui.graphics.Color.Black else MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}
