import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-6 left-4 z-40 flex items-center gap-2 rounded-xl bg-[#1C222B] border border-[#38BDF8]/35 px-3.5 py-2 text-xs font-medium text-[#F4F6F8] shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
      <span>离线模式 · 本地训练与记录可正常使用</span>
    </div>
  );
}
