import React from 'react';

export default function LoadingScreen({ message = 'Đang chuẩn bị không gian Tò He...' }) {
  return (
    <div className="initial-loader active-runtime-loader" aria-label="Đang tải dữ liệu">
      <div className="loader-content">
        <div className="mascot-runner-stage">
          <div className="mascot-aura-glow" />
          <div className="mascot-runner-shadow" />
          <img 
            src="/to-he-mascot-run.webp" 
            alt="Linh vật Tò He Ngựa Hé Đang Chạy" 
            className="mascot-runner-img"
            width="135"
            height="142"
          />
          <div className="mascot-dust-container">
            <span className="dust-puff d-1" />
            <span className="dust-puff d-2" />
            <span className="dust-puff d-3" />
          </div>
          <div className="mascot-ground-track">
            <span className="track-line l-1" />
            <span className="track-line l-2" />
            <span className="track-line l-3" />
          </div>
        </div>

        <div className="loader-text-group">
          <div className="loader-title">Tò He Ngựa Hé</div>
          <div className="loader-track">
            <div className="loader-bar" />
          </div>
          <div className="loader-caption">{message}</div>
        </div>
      </div>
    </div>
  );
}
