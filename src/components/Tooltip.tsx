import { createContext, useCallback, useContext, useState } from "react";
import type { MouseEvent, ReactNode } from "react";

interface TipApi {
  show: (e: MouseEvent, content: ReactNode) => void;
  hide: () => void;
}

const TipContext = createContext<TipApi>({ show: () => {}, hide: () => {} });

export function TooltipProvider({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<{ x: number; y: number; content: ReactNode } | null>(null);
  const show = useCallback((e: MouseEvent, content: ReactNode) => {
    setTip({ x: e.clientX, y: e.clientY, content });
  }, []);
  const hide = useCallback(() => setTip(null), []);
  return (
    <TipContext.Provider value={{ show, hide }}>
      {children}
      {tip && (
        <div
          className="tip"
          style={{
            left: Math.min(tip.x + 14, window.innerWidth - 250),
            top: tip.y + 14,
          }}
        >
          {tip.content}
        </div>
      )}
    </TipContext.Provider>
  );
}

/** 要素に付けるだけでホバー時に説明を出す */
export function useTip(content: () => ReactNode) {
  const { show, hide } = useContext(TipContext);
  return {
    onMouseMove: (e: MouseEvent) => show(e, content()),
    onMouseLeave: hide,
  };
}

export function useTipApi() {
  return useContext(TipContext);
}
