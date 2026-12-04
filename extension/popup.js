const target = 'https://raengdori.github.io/ko-listen/';
const button = document.getElementById('import');
const status = document.getElementById('status');

async function readTranscript() {
  const selectors = [
    'ytd-transcript-segment-renderer .segment-text',
    'transcript-segment-view-model .ytAttributedStringHost',
    'transcript-segment-view-model .ytTranscriptSegmentViewModelText',
    'transcript-segment-view-model [class*="Text"]'
  ];
  function segments() {
    for (const selector of selectors) {
      const lines = [...document.querySelectorAll(selector)]
        .filter(node => node.getClientRects().length)
        .map(node => node.textContent.trim())
        .filter(Boolean);
      if (lines.length) return lines;
    }
    return [];
  }
  function transcriptButton() {
    return [...document.querySelectorAll('button, [role="button"]')].find(node =>
      node.getClientRects().length && /^(show transcript|스크립트 표시|스크립트 보기|자막 스크립트 표시)$/i
        .test((node.getAttribute('aria-label') || node.innerText || '').trim()));
  }
  if (!segments().length) {
    const expand = document.querySelector('ytd-watch-metadata #expand');
    if (expand?.getClientRects().length && !transcriptButton()) expand.click();
    let opened = false;
    for (let i = 0; i < 36 && !segments().length; i++) {
      const control = transcriptButton();
      if (!opened && control) {
        control.click();
        opened = true;
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  const lines = segments();
  if (!lines.length) throw new Error('자막을 찾지 못했어요. 유튜브 영상에서 스크립트 표시를 열고 다시 시도해 주세요.');
  const url = new URL(location.href);
  return {
    url: 'https://www.youtube.com/watch?v=' + url.searchParams.get('v'),
    title: document.title.replace(/\s*-\s*YouTube\s*$/i, ''),
    text: lines.filter((line, i) => line !== lines[i - 1]).join('\n')
  };
}

async function sendToApp(captions) {
  const tab = await chrome.tabs.create({ url: target, active: false });
  const expires = Date.now() + 15000;
  while (Date.now() < expires) {
    const state = await chrome.tabs.get(tab.id);
    if (state.url === target && state.status === 'complete') {
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [captions],
        func: function fillCaptions(data) {
          if (location.origin !== 'https://raengdori.github.io' || location.pathname !== '/ko-listen/') return false;
          const text = document.getElementById('captionInput');
          const url = document.getElementById('url');
          if (!text || !url) return false;
          url.value = data.url;
          text.value = data.text;
          text.dataset.title = data.title;
          text.closest('details').open = true;
          return true;
        }
      }).catch(() => []);
      if (result) {
        await chrome.tabs.update(tab.id, { active: true });
        return;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('ko-listen에서 자막 입력란을 찾지 못했어요. 배포 사이트를 새로고침해 주세요.');
}

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = '유튜브에서 자막을 찾는 중이에요…';
  try {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = new URL(active?.url || 'about:blank');
    if (url.origin !== 'https://www.youtube.com' || url.pathname !== '/watch' ||
        !/^[\w-]{11}$/.test(url.searchParams.get('v') || '')) {
      throw new Error('Chrome에서 유튜브 영상 페이지를 연 뒤 눌러 주세요.');
    }
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: active.id }, func: readTranscript
    });
    if (!result?.text) throw new Error('자막을 가져오지 못했어요. 스크립트 표시를 열고 다시 시도해 주세요.');
    if (result.url !== 'https://www.youtube.com/watch?v=' + url.searchParams.get('v')) {
      throw new Error('자막을 가져오는 동안 영상이 바뀌었어요. 다시 시도해 주세요.');
    }
    status.textContent = 'ko-listen으로 자막을 보내는 중이에요…';
    await sendToApp(result);
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
