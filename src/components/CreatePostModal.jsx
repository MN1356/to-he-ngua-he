import React, { useState } from 'react';
import { X, Sparkles, Image, Tag, User, FileText, CheckCircle2, AlertCircle } from 'lucide-react';

const CATEGORIES = [
  'Sự kiện & Workshop',
  'Góc văn hóa tò he',
  'Báo chí & Truyền thông',
  'Cộng đồng sáng tạo'
];

const SUGGESTED_IMAGES = [
  {
    url: '/news-workshop.jpg',
    title: 'Không gian workshop rộn ràng'
  },
  {
    url: '/news-artisan.jpg',
    title: 'Nghệ nhân nặn tò he truyền thống'
  },
  {
    url: '/news-cafe.jpg',
    title: 'Không gian trà & workshop ấm cúng'
  },
  {
    url: '/to-he-ngua-he-concept.jpg',
    title: 'Tác phẩm Tò He Ngựa Hé độc bản'
  }
];

export default function CreatePostModal({ isOpen, onClose, onSave }) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [author, setAuthor] = useState('Ban Truyền Thông Tò He Ngựa Hé');
  const [imageUrl, setImageUrl] = useState(SUGGESTED_IMAGES[0].url);
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [featured, setFeatured] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề bài viết!');
      return;
    }
    if (!summary.trim()) {
      setError('Vui lòng nhập tóm tắt ngắn cho bài viết!');
      return;
    }
    if (!content.trim()) {
      setError('Vui lòng nhập nội dung chi tiết bài viết!');
      return;
    }

    try {
      setSubmitting(true);
      setError('');

      const newPost = {
        id: 'post_' + Date.now(),
        title: title.trim(),
        category,
        author: author.trim() || 'Ban Truyền Thông',
        image_url: imageUrl.trim() || SUGGESTED_IMAGES[0].url,
        summary: summary.trim(),
        content: content.trim(),
        featured,
        read_time: `${Math.max(2, Math.ceil(content.split(' ').length / 100))} phút đọc`,
        created_at: new Date().toISOString()
      };

      await onSave(newPost);
      onClose();
    } catch (err) {
      setError('Có lỗi xảy ra khi đăng bài: ' + (err.message || 'Thử lại sau'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="news-modal-overlay" onClick={onClose}>
      <div className="news-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="news-modal-header">
          <div className="news-modal-title-group">
            <div className="news-modal-icon">
              <Sparkles size={20} />
            </div>
            <div>
              <h3>Đăng Bài Viết Truyền Thông</h3>
              <p>Chia sẻ tin tức, câu chuyện văn hóa hoặc sự kiện mới nhất</p>
            </div>
          </div>
          <button type="button" className="news-modal-close" onClick={onClose} title="Đóng">
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="news-modal-alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="news-modal-form">
          <div className="news-form-group">
            <label>Tiêu đề bài viết <span className="req">*</span></label>
            <input
              type="text"
              className="news-input"
              placeholder="VD: Khám phá không gian sáng tạo tò he dân gian giữa lòng phố thị"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="news-form-row">
            <div className="news-form-group">
              <label>
                <Tag size={15} /> Chuyên mục
              </label>
              <select
                className="news-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div className="news-form-group">
              <label>
                <User size={15} /> Tác giả / Đơn vị
              </label>
              <input
                type="text"
                className="news-input"
                placeholder="VD: Ban Truyền Thông"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
              />
            </div>
          </div>

          <div className="news-form-group">
            <label>
              <Image size={15} /> Link ảnh bìa đại diện
            </label>
            <input
              type="url"
              className="news-input"
              placeholder="https://..."
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
            />
            <div className="news-suggested-images">
              <span className="news-suggest-label">Hoặc chọn nhanh ảnh mẫu:</span>
              <div className="news-suggest-thumbnails">
                {SUGGESTED_IMAGES.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`news-thumb-btn ${imageUrl === img.url ? 'active' : ''}`}
                    onClick={() => setImageUrl(img.url)}
                    title={img.title}
                  >
                    <img src={img.url} alt={img.title} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="news-form-group">
            <label>Tóm tắt ngắn (1-2 câu mở đầu) <span className="req">*</span></label>
            <textarea
              className="news-textarea news-textarea-short"
              rows={2}
              placeholder="Tóm tắt nội dung chính để hiển thị trên thẻ bài viết..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              required
            />
          </div>

          <div className="news-form-group">
            <label>
              <FileText size={15} /> Nội dung bài viết chi tiết <span className="req">*</span>
            </label>
            <textarea
              className="news-textarea"
              rows={6}
              placeholder="Nhập nội dung đầy đủ của bài viết truyền thông... (Xuống dòng để tạo các đoạn văn)"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
            />
          </div>

          <div className="news-form-checkbox-row">
            <label className="news-checkbox-label">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
              />
              <span>Đánh dấu là bài viết nổi bật (Hiển thị nhãn Tâm điểm)</span>
            </label>
          </div>

          <div className="news-modal-actions">
            <button type="button" className="news-btn-cancel" onClick={onClose} disabled={submitting}>
              Hủy bỏ
            </button>
            <button type="submit" className="news-btn-submit" disabled={submitting}>
              {submitting ? 'Đang xuất bản...' : 'Xuất bản bài viết'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
