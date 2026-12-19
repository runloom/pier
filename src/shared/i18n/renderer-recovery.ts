import type { SupportedLocale } from "./locales.ts";

/** Main must offer recovery even if the app document cannot run JS. */
export const RENDERER_HANG_COPY = {
  "zh-CN": {
    message: "此窗口长时间没有响应",
    detail:
      "可以继续等待，或重新加载界面。终端会话会保留，未保存的编辑可能丢失。",
    wait: "继续等待",
    reload: "重新加载界面",
    failed: "未能重新加载界面",
    retry: "重试",
  },
  en: {
    message: "This window has stopped responding",
    detail:
      "You can wait or reload the interface. Terminal sessions will stay open. Unsaved edits may be lost.",
    wait: "Keep waiting",
    reload: "Reload interface",
    failed: "Couldn’t reload the interface",
    retry: "Retry",
  },
  ja: {
    message: "このウィンドウが応答していません",
    detail:
      "そのまま待つか、画面を再読み込みできます。ターミナルのセッションは維持されますが、未保存の編集内容は失われる可能性があります。",
    wait: "待機を続ける",
    reload: "画面を再読み込み",
    failed: "画面を再読み込みできませんでした",
    retry: "再試行",
  },
  ko: {
    message: "이 창이 응답하지 않습니다",
    detail:
      "계속 기다리거나 화면을 다시 로드할 수 있습니다. 터미널 세션은 유지되지만 저장하지 않은 변경 사항은 사라질 수 있습니다.",
    wait: "계속 기다리기",
    reload: "화면 다시 로드",
    failed: "화면을 다시 로드하지 못했습니다",
    retry: "다시 시도",
  },
} satisfies Record<
  SupportedLocale,
  {
    failed: string;
    retry: string;
    message: string;
    detail: string;
    wait: string;
    reload: string;
  }
>;
