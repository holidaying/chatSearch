<template>
  <!-- 装饰层：网格底纹 + 悬浮图标 + 扫描线 + 四角边框，均为纯装饰，不参与交互 -->
  <!-- 多根节点，DOM 结构与原 LoginView 内联时完全一致，定位仍相对 .login-page -->
  <div class="grid-overlay"></div>

  <div class="decoration-layer">
    <!-- 人 - 行人图标 左上 -->
    <div class="deco-icon deco-person left-top">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="12" cy="5" r="3"/>
        <path d="M12 8v8"/>
        <path d="M8 12l4 4 4-4"/>
        <path d="M7 21l2-3"/>
        <path d="M17 21l-2-3"/>
      </svg>
    </div>

    <!-- 车 - 车辆图标 右上 -->
    <div class="deco-icon deco-car right-top">
      <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"/>
        <circle cx="6.5" cy="16.5" r="2.5"/>
        <circle cx="16.5" cy="16.5" r="2.5"/>
      </svg>
    </div>

    <!-- 物 - 包裹图标 左下 -->
    <div class="deco-icon deco-package left-bottom">
      <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/>
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
        <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
        <line x1="12" y1="22.08" x2="12" y2="12"/>
      </svg>
    </div>

    <!-- 情 - 关系网络图标 右下 -->
    <div class="deco-icon deco-network right-bottom">
      <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="12" cy="5" r="3"/>
        <circle cx="5" cy="19" r="3"/>
        <circle cx="19" cy="19" r="3"/>
        <line x1="12" y1="8" x2="5" y2="16"/>
        <line x1="12" y1="8" x2="19" y2="16"/>
        <circle cx="19" cy="5" r="2"/>
        <line x1="14" y1="6" x2="16" y2="5"/>
      </svg>
    </div>

    <!-- 额外装饰 - 数据流 -->
    <div class="deco-icon deco-data top-center">
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
        <line x1="8" y1="21" x2="16" y2="21"/>
        <line x1="12" y1="17" x2="12" y2="21"/>
        <polyline points="6 8 10 12 6 16"/>
        <line x1="14" y1="10" x2="18" y2="10"/>
        <line x1="14" y1="14" x2="18" y2="14"/>
      </svg>
    </div>

    <!-- 摄像头 -->
    <div class="deco-icon deco-camera bottom-center">
      <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M23 7l-7 5 7 5V7z"/>
        <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
      </svg>
    </div>

    <!-- 定位 -->
    <div class="deco-icon deco-location left-center">
      <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
        <circle cx="12" cy="10" r="3"/>
      </svg>
    </div>

    <!-- 指纹 -->
    <div class="deco-icon deco-fingerprint right-center">
      <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M2 12C2 6.5 6.5 2 12 2a10 10 0 0 1 8 4"/>
        <path d="M5 19.5C5.5 18 6 15 6 12c0-.7.12-1.37.34-2"/>
        <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/>
        <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/>
        <path d="M8.65 22c.21-.66.45-1.32.57-2"/>
        <path d="M14 13.12c0 2.38 0 6.38-1 8.88"/>
        <path d="M2 16h.01"/>
        <path d="M21.8 16c.2-2 .131-5.354 0-6"/>
        <path d="M9 6.8a6 6 0 0 1 9 5.2c0 .47 0 1.17-.02 2"/>
      </svg>
    </div>
  </div>

  <div class="scanline"></div>

  <div class="corner-decor top-left"></div>
  <div class="corner-decor top-right"></div>
  <div class="corner-decor bottom-left"></div>
  <div class="corner-decor bottom-right"></div>
</template>

<style scoped>
/* ============ 装饰层 ============ */

.grid-overlay {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(0, 212, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 212, 255, 0.03) 1px, transparent 1px);
  background-size: 40px 40px;
  z-index: 1;
}

/* Decoration Icons */
.decoration-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 3;
  overflow: hidden;
}

.deco-icon {
  position: absolute;
  color: var(--primary);
  opacity: 0.12;
  animation: floatDeco 6s ease-in-out infinite;
}

.deco-icon svg {
  filter: drop-shadow(0 0 8px currentColor);
}

/* Position & Animation */
.deco-person {
  top: 12%;
  left: 8%;
  animation-delay: 0s;
}
.deco-car {
  top: 15%;
  right: 10%;
  animation-delay: 1s;
  color: var(--secondary);
}
.deco-package {
  bottom: 18%;
  left: 6%;
  animation-delay: 2s;
}
.deco-network {
  bottom: 15%;
  right: 8%;
  animation-delay: 0.5s;
  color: var(--secondary);
}
.deco-data {
  top: 8%;
  left: 50%;
  transform: translateX(-50%);
  animation-delay: 1.5s;
}
.deco-camera {
  bottom: 10%;
  left: 50%;
  transform: translateX(-50%);
  animation-delay: 2.5s;
  color: var(--accent);
}
.deco-location {
  top: 50%;
  left: 4%;
  transform: translateY(-50%);
  animation-delay: 3s;
  color: var(--secondary);
}
.deco-fingerprint {
  top: 50%;
  right: 5%;
  transform: translateY(-50%);
  animation-delay: 1s;
  color: var(--accent);
}

@keyframes floatDeco {
  0%, 100% {
    transform: translateY(0) rotate(0deg);
  }
  25% {
    transform: translateY(-8px) rotate(2deg);
  }
  75% {
    transform: translateY(8px) rotate(-2deg);
  }
}

/* Different float for center items */
.top-center,
.bottom-center {
  animation: floatDecoCenter 7s ease-in-out infinite;
}
.top-center {
  animation-delay: 1.5s;
}
.bottom-center {
  animation-delay: 0s;
}

@keyframes floatDecoCenter {
  0%, 100% {
    transform: translateX(-50%) translateY(0);
  }
  50% {
    transform: translateX(-50%) translateY(-12px);
  }
}

/* Side items */
.left-center,
.right-center {
  animation: floatDecoSide 8s ease-in-out infinite;
}
.left-center {
  animation-delay: 2s;
}
.right-center {
  animation-delay: 0.5s;
}

@keyframes floatDecoSide {
  0%, 100% {
    transform: translateY(-50%) translateX(0);
  }
  50% {
    transform: translateY(-50%) translateX(6px);
  }
}

.scanline {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(0, 212, 255, 0.3),
    rgba(0, 255, 136, 0.2),
    transparent
  );
  animation: scanline 4s linear infinite;
  z-index: 2;
}

/* Corner Decorations */
.corner-decor {
  position: absolute;
  width: 100px;
  height: 100px;
  border: 2px solid rgba(0, 212, 255, 0.2);
  z-index: 5;
}

.corner-decor.top-left {
  top: 20px;
  left: 20px;
  border-right: none;
  border-bottom: none;
}

.corner-decor.top-right {
  top: 20px;
  right: 20px;
  border-left: none;
  border-bottom: none;
}

.corner-decor.bottom-left {
  bottom: 20px;
  left: 20px;
  border-right: none;
  border-top: none;
}

.corner-decor.bottom-right {
  bottom: 20px;
  right: 20px;
  border-left: none;
  border-top: none;
}

@media (max-width: 480px) {
  .corner-decor {
    display: none;
  }
}
</style>
