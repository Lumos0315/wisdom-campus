# Supabase Edge Function：zhipu-proxy

这个函数负责把前端请求转发给智谱 OpenAI 兼容接口，并支持：

- 纯文本请求（默认 `glm-4-flash`）：现有 AI 拆解、路由、草稿；
- 含图片请求（默认 `glm-4v-flash`）：课表截图识别。

智谱 Key 只放在 Supabase Secret，**不要写进前端**。

## 部署

```bash
# 在项目根目录（有 supabase/config.toml 的那一层）
supabase functions deploy zhipu-proxy --no-verify-jwt

# 配置服务端密钥
supabase secrets set ZHIPU_API_KEY=你的智谱Key

# 可选：限制允许来源
supabase secrets set ALLOWED_ORIGINS=https://你的站点域名,http://localhost:3000
```

## 请求格式

文本：

```json
{ "messages": [{ "role": "user", "content": "论文读不懂怎么办" }], "temperature": 0.3 }
```

图片（课表识别）：

```json
{
  "model": "glm-4v-flash",
  "temperature": 0.1,
  "messages": [{
    "role": "user",
    "content": [
      { "type": "text", "text": "识别这张课表，只返回 JSON..." },
      { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,..." } }
    ]
  }]
}
```

返回为标准 OpenAI 兼容结构：`choices[0].message.content`。

## 注意

- `glm-4v-flash` 是智谱的视觉模型，识别课表截图时建议把图片压到长边 1600px 以内再上传。
- 若你的账号没有开通视觉模型，请求会返回上游错误，前端应回退到“示例课表/手动修改”。
- 生产环境建议在代理层再加请求频率限制、图片大小限制和内容审核。
