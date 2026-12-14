/* AI 代理配置。
 *
 * 前端不保存智谱 API Key。智谱 Key 只放在 Supabase Edge Function
 * （zhipu-proxy）的服务端环境变量中，由代理转发调用。
 *
 * - WC_AI_PROXY_URL：已部署的代理地址。留空时应用完全使用本地规则，不联网。
 * - 不要把智谱 Key、Supabase service_role key 或任何服务端密钥写进这个文件。
 * - 是否“已接入 AI”由 js/ai-client.js 的 isConfigured() / hasApiKey() 同步判断。
 */
window.WC_AI_PROXY_URL = 'https://lwlbhfjfivczrhfmgwnw.supabase.co/functions/v1/zhipu-proxy';
