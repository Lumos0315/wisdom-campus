export function isWeChatBrowser() { return /MicroMessenger/i.test(navigator.userAgent || ''); }
export function supportsSpeechRecognition() { return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition); }
export function startVoiceInput({ onInterim, onResult, onError, onEnd }) {
  if (isWeChatBrowser() && !supportsSpeechRecognition()) {
    onError?.('当前处于微信内置浏览器，语音接口受限，请直接输入文字或在系统浏览器打开。');
    return { stop() {} };
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    onError?.('当前浏览器暂不支持原生语音识别（推荐 Chrome / Edge / Safari），请直接文字提问。');
    return { stop() {} };
  }
  const recog = new SR();
  recog.lang = 'zh-CN';
  recog.continuous = false;
  recog.interimResults = true;
  recog.maxAlternatives = 1;
  let finalText = '';
  recog.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) finalText += t;
      else interim += t;
    }
    if (interim) onInterim?.(finalText + interim);
    if (finalText) onResult?.(finalText.trim());
  };
  recog.onerror = (event) => {
    const code = event?.error || 'unknown';
    if (code === 'not-allowed') onError?.('未授予麦克风权限，请在浏览器地址栏允许麦克风访问。');
    else if (code === 'no-speech') onError?.('没有听到语音输入，请靠近麦克风重试。');
    else onError?.(`语音识别暂停（${code}），请重试或改为文字输入。`);
  };
  recog.onend = () => onEnd?.(finalText.trim());
  try {
    recog.start();
  } catch (err) { onError?.('启动语音识别失败，请稍后重试。'); }
  return {
    stop() {
      try { recog.stop(); } catch {}
    }
  };
}
export function compressNoticeImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('无法解析该图片格式'));
      img.onload = () => {
        if (!img.width || !img.height) {
          reject(new Error('图片尺寸无效'));
          return;
        }
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        try {
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('浏览器不支持图片压缩画布'));
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch {
          reject(new Error('图片压缩失败'));
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
export async function recognizeNoticePhoto(file) {
  const dataUrl = await compressNoticeImage(file);
  const proxyUrl = typeof window !== 'undefined' ? (window.WC_AI_PROXY_URL || '') : '';
  if (proxyUrl) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 20000) : null;
    try {
      const res = await fetch(proxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(controller ? { signal: controller.signal } : {}),
        body: JSON.stringify({
          model: 'glm-4v-flash',
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: '你是一个校园通知识别助手。请提取这张校园通知/公告图片中的核心文字，并总结成一句学生最想问的问题（25字以内）。严格返回 JSON：{"extracted":"提取的关键通知内容","question":"建议检索的问题"}'
                },
                {
                  type: 'image_url',
                  image_url: { url: dataUrl }
                }
              ]
            }
          ],
          temperature: 0.2
        })
      });
      if (res.ok) {
        const json = await res.json();
        const rawText = json?.choices?.[0]?.message?.content || json?.content || '';
        const m = String(rawText).match(/\{[\s\S]*\}/);
        if (m) {
          try {
            const parsed = JSON.parse(m[0]);
            if (parsed.question || parsed.extracted) {
              return {
                previewUrl: dataUrl,
                extracted: String(parsed.extracted || '').trim(),
                question: String(parsed.question || parsed.extracted || '').trim().slice(0, 60),
                via: 'zhipu-vision'
              };
            }
          } catch {}
        }
        if (rawText) {
          return {
            previewUrl: dataUrl,
            extracted: String(rawText).trim().slice(0, 260),
            question: String(rawText).trim().split(/[。\n]/)[0].slice(0, 48),
            via: 'zhipu-vision'
          };
        }
      }
    } catch (err) { console.warn('[speech-ocr] 视觉接口暂不可用，切换本机文件名/人工补全模式:', err.message); }
    finally { if (timer) clearTimeout(timer); }
  }
  const fname = String(file.name || '').replace(/\.[^.]+$/, '');
  const guessed = /(四六级|补考|缓考|转专业|奖学金|宿舍|断电|报到|选课|快递|毕业)/.exec(fname);
  return {
    previewUrl: dataUrl,
    extracted: guessed ? `已识别通知主题关键词「${guessed[1]}」（离线演示模式，可直接补充具体问题文字）` : '已载入通知图片（当前环境未联通视觉模型，请在下方直接确认或修改要检索的问题）',
    question: guessed ? `${guessed[1]}怎么办理和注意什么` : '校园通知里的截止时间与流程怎么核对',
    via: 'fallback'
  };
}
