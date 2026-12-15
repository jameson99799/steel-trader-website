// Shared AI client helpers for server-side SEO automation.
// Keeps channel resolution, non-streaming chat completion and JSON extraction
// in one place so the SEO endpoints can be unit-tested with an injected
// `httpRequest` / `getOne`.

export function extractJson(text) {
    if (text == null) return null
    if (typeof text === 'object') return text
    let str = String(text).trim()
    if (!str) return null
    const fence = str.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fence) str = fence[1].trim()
    try { return JSON.parse(str) } catch (e) { /* keep trying */ }
    const brace = str.match(/\{[\s\S]*\}/)
    if (brace) {
        try { return JSON.parse(brace[0]) } catch (e) { /* fall through */ }
    }
    const bracket = str.match(/\[[\s\S]*\]/)
    if (bracket) {
        try { return JSON.parse(bracket[0]) } catch (e) { /* fall through */ }
    }
    return null
}

export function resolveAiChannel(getOne, channelId) {
    if (channelId) return getOne('SELECT * FROM ai_channels WHERE id = ?', [channelId])
    return getOne('SELECT * FROM ai_channels WHERE is_default = 1') ||
        getOne('SELECT * FROM ai_channels ORDER BY id ASC LIMIT 1')
}

export function channelModel(channel, model) {
    if (model) return model
    if (channel?.default_model) return channel.default_model
    try {
        const list = JSON.parse(channel?.models || '[]')
        if (Array.isArray(list) && list.length) return list[0]
    } catch (e) { /* ignore */ }
    return 'gpt-3.5-turbo'
}

/**
 * Non-streaming chat completion returning parsed JSON (or null when the model
 * did not return valid JSON).
 */
export async function callAiJson({ channel, model, system, user, httpRequest, temperature = 0.2, maxTokens = 1500, timeoutMs = 90000 }) {
    if (!channel) {
        const err = new Error('未配置 AI 渠道，请先在 AI 设置中添加')
        err.statusCode = 400
        throw err
    }
    const apiUrl = String(channel.api_url || '').replace(/\/$/, '') + '/chat/completions'
    const result = await httpRequest(apiUrl, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${channel.api_key}`,
            'Content-Type': 'application/json'
        }
    }, {
        model: channelModel(channel, model),
        messages: [
            { role: 'system', content: system },
            { role: 'user', content: user }
        ],
        temperature,
        max_tokens: maxTokens,
        stream: false
    }, timeoutMs)

    if (!result || result.status !== 200) {
        const msg = result?.body?.error?.message || (typeof result?.body === 'string' ? result.body : JSON.stringify(result?.body || {}))
        const err = new Error(`AI API ${result?.status || 'error'}: ${String(msg).slice(0, 300)}`)
        err.statusCode = 502
        throw err
    }
    const content = result.body?.choices?.[0]?.message?.content ?? result.body?.choices?.[0]?.text ?? ''
    return { json: extractJson(content), raw: content }
}

export function defaultHttpRequest(urlStr, options = {}, body = null, timeoutMs = 90000) {
    const fetchOpts = {
        method: options.method || 'GET',
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'application/json',
            ...(options.headers || {})
        },
        redirect: 'follow',
        signal: AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined
    }
    if (body) fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body)
    return fetch(urlStr, fetchOpts).then(async res => {
        const raw = await res.text()
        try { return { status: res.status, body: JSON.parse(raw) } }
        catch (e) { return { status: res.status, body: raw } }
    })
}
