import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, FileDown, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

const STANDALONE_HREF = '/wenhe-plank-standalone.html';
const STANDALONE_FILENAME = '稳核Plank-手机电脑单页离线版.html';
const APK_DOWNLOAD_HREF = '/download-apk';
const APK_FILENAME = 'wenhe-plank-xiaomi14pro.apk';

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const isNativeApp = Capacitor.isNativePlatform();
  const isStandaloneFile =
    __IS_SINGLEFILE__ ||
    (typeof window !== 'undefined' && window.location.protocol === 'file:');

  // Hide install/download UI when running inside native APK, standalone HTML, or installed PWA
  if (isNativeApp || isInstalled || isStandaloneFile) {
    return null;
  }

  const triggerStandaloneDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const res = await fetch(STANDALONE_HREF);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(
        new Blob([blob], { type: 'application/octet-stream' })
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = STANDALONE_FILENAME;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      const a = document.createElement('a');
      a.href = '/download-standalone';
      a.download = STANDALONE_FILENAME;
      a.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="space-y-2">
          <a
            href={APK_DOWNLOAD_HREF}
            download={APK_FILENAME}
            className="w-full min-h-[46px] px-4 rounded-2xl bg-[#C8F53B] text-[#0B0D10] hover:bg-[#d6fc59] font-bold text-xs flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">下载安卓原生 APK</span>
          </a>

          <button
            type="button"
            onClick={() => void triggerStandaloneDownload()}
            disabled={downloading}
            className="w-full min-h-[42px] px-4 rounded-xl bg-[#1C222B] hover:bg-[#252D39] text-[#D3DCE6] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <FileDown className="w-3.5 h-3.5 shrink-0" />
            <span>
              {downloading ? '正在打包下载...' : '下载电脑/手机单页 HTML'}
            </span>
          </button>

          {isInstallable && (
            <button
              type="button"
              onClick={async () => {
                await install();
              }}
              className="w-full min-h-[40px] px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-[#A9B4C2] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>安装 PWA 到桌面</span>
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="min-h-[40px] px-3 rounded-xl text-xs font-semibold bg-[#C8F53B] text-[#0B0D10] hover:bg-[#d6fc59] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>下载 App</span>
        </button>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="w-full sm:max-w-md bg-[#14181F] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#C8F53B]/15 text-[#C8F53B] flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#F4F6F8]">
                    安装「稳核 Plank」离线版
                  </h3>
                  <p className="text-xs text-[#8E98A8]">
                    安卓独立 APK（无浏览器地址栏）或跨平台单页 HTML
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="关闭窗口"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#1C222B] text-[#D3DCE6] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <a
                href={APK_DOWNLOAD_HREF}
                download={APK_FILENAME}
                className="w-full min-h-[50px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] hover:bg-[#d6fc59] font-bold text-sm flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
              >
                <Smartphone className="w-4 h-4" />
                <span>下载安卓 APK 安装包（适配小米 14 Pro）</span>
              </a>

              <button
                type="button"
                onClick={() => void triggerStandaloneDownload()}
                disabled={downloading}
                className="w-full min-h-[46px] rounded-2xl bg-[#1C222B] hover:bg-[#252D39] text-[#F4F6F8] font-semibold text-xs flex items-center justify-center gap-2 transition-colors active:scale-[0.98] disabled:opacity-60"
              >
                <FileDown className="w-4 h-4 text-[#C8F53B]" />
                <span>
                  {downloading ? '正在下载...' : '下载电脑 / 通用单页 HTML 离线版'}
                </span>
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs text-[#A9B4C2] leading-relaxed">
              <p className="text-[#F4F6F8] font-semibold">小米 14 Pro 安装提示：</p>
              <p>
                <span className="text-[#C8F53B] font-semibold">直接安装 APK：</span>
                下载后点击安装包，若澎湃 OS 提示未知来源，允许安装即可。安装后拥有独立图标、无地址栏、纯黑状态栏与训练常亮防息屏。
              </p>
              <p>
                <span className="text-[#C8F53B] font-semibold">电脑端：</span>
                直接双击单页 <code className="text-[#F4F6F8]">.html</code> 文件即可离线使用。
              </p>
              {isIOS && (
                <p>
                  <span className="text-[#C8F53B] font-semibold">iPhone：</span>
                  在线版可通过 Safari 底部「分享 → 添加到主屏幕」获得原生全屏图标。
                </p>
              )}
            </div>

            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  await install();
                  setShowModal(false);
                }}
                className="mt-4 w-full min-h-[44px] rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-[#F4F6F8] font-semibold text-xs flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4 text-[#C8F53B]" />
                <span>或者直接安装当前网页版 PWA</span>
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
