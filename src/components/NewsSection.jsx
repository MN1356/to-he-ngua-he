import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Newspaper,
  Calendar,
  Clock,
  User,
  ArrowRight,
  ArrowLeft,
  X,
  Plus,
  Share2,
  Bookmark,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Check,
  Filter,
  Trash2
} from 'lucide-react';

const DEFAULT_POSTS = [
  {
    id: 'post_default_1',
    title: 'Khai mạc chuỗi Workshop Tò He Ngựa Hé: Thổi làn gió mới vào nghệ thuật dân gian',
    category: 'Sự kiện & Workshop',
    author: 'Ban Truyền Thông Tò He Ngựa Hé',
    image_url: '/news-workshop.jpg',
    image_alt: 'Không gian trải nghiệm tự tay nặn tò he hình ngựa hé và hoa sen tại workshop Tò He Ngựa Hé',
    image_caption: 'Các bạn trẻ và gia đình hào hứng trải nghiệm nặn tò he dân gian tại workshop Tò He Ngựa Hé',
    summary: 'Sự kiện chào đón hơn 100 bạn trẻ và các gia đình tham gia trải nghiệm tự tay nặn bột, tạo hình những nhân vật tò he sống động cùng nghệ nhân làng nghề.',
    content: `Không gian workshop Tò He Ngựa Hé trong ngày khai mạc ngập tràn sắc màu và tiếng cười rộn rã. Từ những khối bột nếp dẻo thơm kết hợp cùng màu sắc tự nhiên từ gấc, dành dành, lá dứa, những đôi bàn tay khéo léo đã biến hóa thành những chú ngựa hé, bông hoa và linh vật dân gian ngộ nghĩnh.\n\nĐại diện ban tổ chức chia sẻ: "Chúng tôi mong muốn biến tò he từ một món quà lưu niệm đơn sơ trên phố thành một trải nghiệm văn hoá sống động, nơi mỗi người tự tay tìm lại sự thư thái và sáng tạo của riêng mình."\n\nBuổi workshop không chỉ đem lại kiến thức về kỹ thuật luộc bột, phối màu mà còn là cầu nối gắn kết gia đình, bạn bè trong một không gian đậm chất mộc mạc và an yên.`,
    featured: true,
    read_time: '3 phút đọc',
    created_at: '2026-03-10T09:00:00.000Z'
  },
  {
    id: 'post_default_2',
    title: 'Gìn giữ hồn quê qua từng thớ bột màu: Nghệ thuật tò he và câu chuyện làng nghề',
    category: 'Góc văn hóa tò he',
    author: 'Nghệ nhân Đình Tuấn',
    image_url: '/news-artisan.jpg',
    image_alt: 'Nghệ nhân làng nghề Xuân La tỉ mỉ nặn tò he hình ngựa hé truyền thống trên que tre',
    image_caption: 'Nụ cười hiền hậu của nghệ nhân truyền thống bên các tác phẩm tò he ngựa hé rực rỡ sắc màu',
    summary: 'Từ gạo nếp thơm ngon đến que tre mộc mạc, tò he là sự đúc kết tài hoa của cha ông qua hàng thế kỷ, biểu trưng cho sự mộc mạc mà tinh tế của văn hóa Bắc Bộ.',
    content: `Nghề nặn tò he truyền thống vốn có gốc gác từ làng Xuân La (Hà Nội), đã trải qua biết bao thăng trầm của thời gian. Khác với những món đồ chơi công nghiệp hiện đại, tò he được làm từ nguyên liệu ăn được: gạo nếp dẻo, đường mạch nha và màu sắc tự nhiên từ thảo mộc.\n\n"Mỗi con tò he được nặn ra là một câu chuyện. Người nghệ nhân không chỉ tạo hình, mà đang gửi gắm cái tâm, cái tình của đất trời làng quê vào từng nếp gấp que tre," nghệ nhân chia sẻ.\n\nTại Tò He Ngựa Hé, bạn sẽ được lắng nghe những câu chuyện truyền nghề, bí quyết giữ độ dẻo của bột qua từng mùa thời tiết và kỹ thuật vuốt que tre sao cho đứng dáng.`,
    featured: false,
    read_time: '4 phút đọc',
    created_at: '2026-03-08T14:30:00.000Z'
  },
  {
    id: 'post_default_3',
    title: 'Báo chí đưa tin: Tò He Ngựa Hé - Điểm hẹn cuối tuần độc đáo của giới trẻ',
    category: 'Báo chí & Truyền thông',
    author: 'Tạp chí Văn Hóa & Nghệ Thuật',
    image_url: '/news-cafe.jpg',
    image_alt: 'Không gian workshop kết hợp trà truyền thống ấm cúng tại Tò He Ngựa Hé',
    image_caption: 'Điểm hẹn cuối tuần thu hút đông đảo bạn trẻ yêu thích văn hóa dân gian và nghệ thuật thủ công',
    summary: 'Mô hình kết hợp giữa thưởng trà, cà phê và workshop tò he dân gian đang tạo nên cơn sốt nhẹ trong cộng đồng yêu mến giá trị truyền thống.',
    content: `Giữa nhịp sống đô thị hối hả và màn hình số, giới trẻ ngày nay đang có xu hướng tìm về những hoạt động thủ công mang tính xúc giác và nuôi dưỡng tinh thần. Tò He Ngựa Hé ra đời như một nốt trầm sâu lắng, thu hút đông đảo bạn trẻ vào mỗi dịp cuối tuần.\n\nBài viết trên Tạp chí ghi nhận: "Không gian mộc mạc với ánh đèn vàng ấm, tiếng nhạc du dương cùng mùi hương bột nếp thơm mát đã giúp các bạn trẻ xua tan căng thẳng sau chuỗi ngày làm việc bận rộn."\n\nNhiều bạn học viên chia sẻ cảm giác phấn khích khi lần đầu tiên nặn được một tác phẩm hoàn chỉnh do chính tay mình hoàn thiện để tặng người thân.`,
    featured: false,
    read_time: '3 phút đọc',
    created_at: '2026-03-05T10:15:00.000Z'
  },
  {
    id: 'post_default_4',
    title: 'Triển lãm mini: Khi linh vật dân gian gặp gỡ phong cách tạo hình hiện đại',
    category: 'Cộng đồng sáng tạo',
    author: 'CLB Sáng Tạo Tò He Trẻ',
    image_url: '/to-he-ngua-he-concept.jpg',
    image_alt: 'Tác phẩm tò he tạo hình linh vật ngựa hé độc bản kết hợp tranh thủy mặc phong cảnh',
    image_caption: 'Linh vật Ngựa Hé - Biểu tượng sáng tạo kết nối giữa truyền thống dân gian và mỹ thuật đương đại',
    summary: 'Chiêm ngưỡng những tác phẩm tò he độc bản được các bạn học viên sáng tạo: từ 12 con giáp cách điệu đến các nhân vật truyện tranh ngộ nghĩnh.',
    content: `Ai bảo tò he chỉ nặn được mâm ngũ quả hay con gà trống? Tại triển lãm mini Tò He Ngựa Hé tuần qua, các tác phẩm của học viên đã khiến người xem trầm trồ bởi sự phá cách đầy bất ngờ.\n\nTừ chú mèo máy Doraemon, phi hành gia tí hon, cho đến các linh thú thần thoại được tạo tác bằng chất liệu bột tò he truyền thống nhưng với bảng màu pastel hiện đại.\n\nTriển lãm là minh chứng sống động rằng nghệ thuật truyền thống hoàn toàn có thể song hành cùng hơi thở thời đại nếu chúng ta mở lòng đón nhận và trao cho người trẻ cơ hội sáng tạo.`,
    featured: false,
    read_time: '2 phút đọc',
    created_at: '2026-03-01T16:00:00.000Z'
  }
];

export default function NewsSection({ session, onOpenLogin }) {
  // Posts state with localStorage persistence and auto-migration from external unsplash URLs
  const [posts, setPosts] = useState(() => {
    try {
      const saved = localStorage.getItem('tohe_media_posts');
      if (saved) {
        let parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const localImages = ['/news-workshop.jpg', '/news-artisan.jpg', '/news-cafe.jpg', '/to-he-ngua-he-concept.jpg'];
          const defaultAlts = [
            'Không gian trải nghiệm tự tay nặn tò he hình ngựa hé và hoa sen tại workshop Tò He Ngựa Hé',
            'Nghệ nhân làng nghề Xuân La tỉ mỉ nặn tò he hình ngựa hé truyền thống trên que tre',
            'Không gian workshop kết hợp trà truyền thống ấm cúng tại Tò He Ngựa Hé',
            'Tác phẩm tò he tạo hình linh vật ngựa hé độc bản kết hợp tranh thủy mặc phong cảnh'
          ];
          let hasMigrated = false;
          parsed = parsed.map((post, idx) => {
            let updated = { ...post };
            if (!post.image_url || post.image_url.includes('unsplash.com')) {
              hasMigrated = true;
              updated.image_url = localImages[idx % localImages.length];
            }
            if (!post.image_alt) {
              hasMigrated = true;
              updated.image_alt = defaultAlts[idx % defaultAlts.length];
            }
            return updated;
          });
          if (hasMigrated) {
            localStorage.setItem('tohe_media_posts', JSON.stringify(parsed));
          }
          return parsed;
        }
      }
    } catch (e) {}
    return DEFAULT_POSTS;
  });

  // Category filter
  const [activeCategory, setActiveCategory] = useState('Tất cả');

  // Reader Drawer state (Active post to view in slide-out drawer)
  const [readingPost, setReadingPost] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Carousel & swipe state
  const carouselRef = useRef(null);
  const drawerBodyRef = useRef(null);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(true);
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);

  // Cuộn lên đầu trang bài viết mỗi khi mở bài mới
  useEffect(() => {
    if (readingPost && drawerBodyRef.current) {
      drawerBodyRef.current.scrollTop = 0;
    }
  }, [readingPost]);

  // Persist posts
  useEffect(() => {
    try {
      localStorage.setItem('tohe_media_posts', JSON.stringify(posts));
    } catch (e) {}
  }, [posts]);

  // Sync when admin publishes or modifies posts in dashboard
  useEffect(() => {
    const handleStorage = () => {
      try {
        const saved = localStorage.getItem('tohe_media_posts');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) setPosts(parsed);
        }
      } catch (e) {}
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Lock body scroll when drawer is open
  useEffect(() => {
    if (readingPost) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [readingPost]);

  // ESC to close drawer
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && readingPost) {
        setReadingPost(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [readingPost]);

  // Categories list
  const categories = ['Tất cả', 'Sự kiện & Workshop', 'Góc văn hóa tò he', 'Báo chí & Truyền thông', 'Cộng đồng sáng tạo'];

  const filteredPosts = posts.filter((post) => {
    if (activeCategory === 'Tất cả') return true;
    return post.category === activeCategory;
  });

  // Carousel scroll handler to track active index & navigation buttons
  const handleScroll = () => {
    if (carouselRef.current) {
      const container = carouselRef.current;
      const { scrollLeft, scrollWidth, clientWidth } = container;
      const overflows = scrollWidth > clientWidth + 10;
      setHasOverflow(overflows);
      setCanScrollPrev(overflows && scrollLeft > 6);
      setCanScrollNext(overflows && scrollLeft < scrollWidth - clientWidth - 6);

      const center = container.getBoundingClientRect().left + clientWidth / 2;
      const cards = Array.from(container.children);
      let closestIdx = 0;
      let minDiff = Infinity;

      cards.forEach((card, idx) => {
        const rect = card.getBoundingClientRect();
        const cardCenter = rect.left + rect.width / 2;
        const diff = Math.abs(center - cardCenter);
        if (diff < minDiff) {
          minDiff = diff;
          closestIdx = idx;
        }
      });
      setActiveCardIdx(closestIdx);
    }
  };

  // Cuộn sang trái hoặc phải theo thẻ bài viết
  const handleScrollPrev = () => {
    if (carouselRef.current) {
      const card = carouselRef.current.querySelector('.news-card');
      const scrollStep = card ? card.offsetWidth + 24 : 360;
      carouselRef.current.scrollBy({ left: -scrollStep, behavior: 'smooth' });
    }
  };

  const handleScrollNext = () => {
    if (carouselRef.current) {
      const card = carouselRef.current.querySelector('.news-card');
      const scrollStep = card ? card.offsetWidth + 24 : 360;
      carouselRef.current.scrollBy({ left: scrollStep, behavior: 'smooth' });
    }
  };

  // Cập nhật trạng thái nút cuộn khi danh sách bài viết thay đổi hoặc resize cửa sổ
  useEffect(() => {
    const updateScrollButtons = () => {
      if (carouselRef.current) {
        const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
        const overflows = scrollWidth > clientWidth + 10;
        setHasOverflow(overflows);
        setCanScrollPrev(overflows && scrollLeft > 6);
        setCanScrollNext(overflows && scrollLeft < scrollWidth - clientWidth - 6);
      }
    };
    updateScrollButtons();
    const timer = setTimeout(updateScrollButtons, 50);
    const timer2 = setTimeout(updateScrollButtons, 200);
    window.addEventListener('resize', updateScrollButtons);
    return () => {
      clearTimeout(timer);
      clearTimeout(timer2);
      window.removeEventListener('resize', updateScrollButtons);
    };
  }, [filteredPosts.length, activeCategory]);

  const scrollToIdx = (idx) => {
    if (carouselRef.current && carouselRef.current.children[idx]) {
      carouselRef.current.children[idx].scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest'
      });
      setActiveCardIdx(idx);
    }
  };

  // Touch handlers for mobile swipe
  const handleTouchStart = (e) => {
    if (e.touches && e.touches.length === 1) {
      touchStartX.current = e.touches[0].clientX;
      touchStartY.current = e.touches[0].clientY;
    }
  };

  const handleTouchEnd = (e) => {
    if (!e.changedTouches || e.changedTouches.length === 0) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;

    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 45) {
      if (deltaX < 0 && activeCardIdx < filteredPosts.length - 1) {
        scrollToIdx(activeCardIdx + 1);
      } else if (deltaX > 0 && activeCardIdx > 0) {
        scrollToIdx(activeCardIdx - 1);
      }
    }
  };

  // Add new post handler
  const handleSavePost = async (newPost) => {
    setPosts((prev) => [newPost, ...prev]);
    setActiveCardIdx(0);
    // Optionally open drawer for newly published post
    setReadingPost(newPost);
  };

  // Delete post handler
  const handleDeletePost = (e, postId) => {
    e.stopPropagation();
    if (window.confirm('Bạn có chắc chắn muốn xóa bài viết truyền thông này?')) {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      if (readingPost?.id === postId) {
        setReadingPost(null);
      }
    }
  };

  // Drawer Next/Prev navigation
  const handleNavDrawer = (direction) => {
    if (!readingPost) return;
    const currentIdx = filteredPosts.findIndex((p) => p.id === readingPost.id);
    if (direction === 'next' && currentIdx < filteredPosts.length - 1) {
      setReadingPost(filteredPosts[currentIdx + 1]);
    } else if (direction === 'prev' && currentIdx > 0) {
      setReadingPost(filteredPosts[currentIdx - 1]);
    }
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: readingPost?.title,
        text: readingPost?.summary,
        url: window.location.href
      }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const formatDate = (dateStr) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });
    } catch (e) {
      return dateStr;
    }
  };

  return (
    <section id="news" className="landing-section news-section-container">
      <div className="section-header">
        <span className="section-badge">Bản tin & Truyền thông</span>
        <h2 className="section-title">Dấu Ấn Tò He & Nhịp Đập Sự Kiện</h2>
        <p className="section-desc">
          Cập nhật các hoạt động workshop, góc văn hoá dân gian, tin tức báo chí và câu chuyện sáng tạo từ Tò He Ngựa Hé.
        </p>
      </div>

      {/* Action Bar: Filter Pills + Add Post Button */}
      <div className="news-action-bar">
        <div className="news-category-pills">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`news-cat-pill ${activeCategory === cat ? 'active' : ''}`}
              onClick={() => {
                setActiveCategory(cat);
                setActiveCardIdx(0);
                if (carouselRef.current) carouselRef.current.scrollLeft = 0;
              }}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Carousel Container */}
      <div className="features-carousel-container news-carousel-wrapper">
        {/* Nút lướt sang trái < (chỉ hiện khi các thẻ bài viết dài tràn màn hình) */}
        {hasOverflow && (
          <button
            type="button"
            className="news-side-nav-btn prev"
            onClick={handleScrollPrev}
            disabled={!canScrollPrev}
            aria-label="Bài trước"
            title="Xem các bài viết trước"
          >
            <ChevronLeft size={24} />
          </button>
        )}

        <div
          className={`features-grid news-cards-grid ${filteredPosts.length <= 1 || !hasOverflow ? 'is-centered' : ''}`}
          ref={carouselRef}
          onScroll={handleScroll}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {filteredPosts.map((post, index) => {
            const isActive = activeCardIdx === index;
            const isFeatured = post.featured;

            return (
              <div
                key={post.id}
                className={`feature-card news-card ${isFeatured ? 'featured' : ''} ${isActive ? 'is-active' : ''}`}
                onClick={() => setReadingPost(post)}
              >
                {/* Ribbon Tag */}
                {isFeatured && <div className="plan-ribbon">Tâm Điểm</div>}

                {/* Cover Image Thumbnail */}
                <div className="news-card-media">
                  <img
                    src={post.image_url}
                    alt={post.image_alt || post.title}
                    width="360"
                    height="190"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = '/news-workshop.jpg';
                    }}
                  />
                  <span className="news-card-badge">{post.category}</span>
                </div>

                {/* Metadata Row */}
                <div className="news-card-meta">
                  <span className="news-meta-item">
                    <Calendar size={13} />
                    {formatDate(post.created_at)}
                  </span>
                  <span className="news-meta-item">
                    <Clock size={13} />
                    {post.read_time || '3 phút đọc'}
                  </span>
                </div>

                {/* Title */}
                <h3 className="news-card-title" title={post.title}>
                  {post.title}
                </h3>

                {/* Short Summary */}
                <p className="news-card-summary">
                  {post.summary}
                </p>

                {/* Card Footer: Author + Read Action */}
                <div className="news-card-footer">
                  <span className="news-card-author">
                    <User size={13} />
                    <span className="author-name">{post.author}</span>
                  </span>

                  <button
                    type="button"
                    className="btn-read-drawer"
                    onClick={(e) => {
                      e.stopPropagation();
                      setReadingPost(post);
                    }}
                  >
                    <span>Đọc bài</span>
                    <ArrowRight size={15} />
                  </button>
                </div>

                {/* Quick Delete action for admin or creator */}
                {session?.user && (
                  <button
                    type="button"
                    className="news-card-del-btn"
                    onClick={(e) => handleDeletePost(e, post.id)}
                    title="Xóa bài viết này"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Nút lướt sang phải > (chỉ hiện khi các thẻ bài viết dài tràn màn hình) */}
        {hasOverflow && (
          <button
            type="button"
            className="news-side-nav-btn next"
            onClick={handleScrollNext}
            disabled={!canScrollNext}
            aria-label="Bài tiếp theo"
            title="Xem các bài viết tiếp theo"
          >
            <ChevronRight size={24} />
          </button>
        )}
      </div>

      {/* ========================================================= */}
      {/* SLIDE-OUT DRAWER: NGĂN KÉO ĐỌC BÀI VIẾT CHI TIẾT          */}
      {/* ========================================================= */}
      {readingPost && typeof document !== 'undefined' && createPortal(
        <div 
          className="news-drawer-backdrop" 
          onClick={() => setReadingPost(null)}
          title="Nhấp vào khoảng trống để đóng bài viết"
        >
          {/* Nút gợi ý thoát nhanh nổi bên cạnh nền mờ */}
          <div className="news-drawer-backdrop-hint">
            <X size={15} />
            <span>Nhấp vào khoảng trống bên ngoài để đóng</span>
          </div>

          <div
            className="news-drawer-panel"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            {/* Drawer Top Sticky Header */}
            <div className="news-drawer-header">
              <div className="news-drawer-header-left">
                <button
                  type="button"
                  className="news-drawer-back-btn"
                  onClick={() => setReadingPost(null)}
                  title="Quay lại danh sách"
                >
                  <ChevronLeft size={20} />
                  <span>Quay lại</span>
                </button>
                <span className="news-drawer-cat-pill">{readingPost.category}</span>
              </div>

              <div className="news-drawer-header-actions">
                <button
                  type="button"
                  className="news-drawer-icon-btn"
                  onClick={handleShare}
                  title="Chia sẻ bài viết"
                >
                  {copiedLink ? <Check size={18} style={{ color: 'var(--success)' }} /> : <Share2 size={18} />}
                </button>
                <button
                  type="button"
                  className="news-drawer-close-btn"
                  onClick={() => setReadingPost(null)}
                  title="Đóng ngăn kéo (ESC)"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Drawer Scrollable Body Content */}
            <div className="news-drawer-body" ref={drawerBodyRef}>
              {/* Meta information */}
              <div className="news-drawer-meta-row">
                <span className="news-drawer-meta-item">
                  <Calendar size={15} />
                  {formatDate(readingPost.created_at)}
                </span>
                <span className="news-drawer-meta-item">
                  <Clock size={15} />
                  {readingPost.read_time || '3 phút đọc'}
                </span>
                <span className="news-drawer-meta-item">
                  <User size={15} />
                  {readingPost.author}
                </span>
              </div>

              {/* Title */}
              <h1 className="news-drawer-title">{readingPost.title}</h1>

              {/* Lead Summary */}
              <div className="news-drawer-lead">
                {readingPost.summary}
              </div>

              {/* Hero Image */}
              <figure className="news-drawer-image-wrap">
                <img
                  src={readingPost.image_url}
                  alt={readingPost.image_alt || readingPost.title}
                  width="680"
                  height="380"
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = '/news-workshop.jpg';
                  }}
                />
                <figcaption className="news-drawer-image-caption">
                  {readingPost.image_caption || 'Hình ảnh hoạt động tại workshop Tò He Ngựa Hé'}
                </figcaption>
              </figure>

              {/* Detailed Content Paragraphs */}
              <div className="news-drawer-content-paragraphs">
                {readingPost.content.split('\n').map((paragraph, pIdx) => {
                  const trimmed = paragraph.trim();
                  if (!trimmed) return null;
                  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
                    return (
                      <blockquote key={pIdx} className="news-drawer-quote">
                        {trimmed}
                      </blockquote>
                    );
                  }
                  return <p key={pIdx}>{trimmed}</p>;
                })}
              </div>

              {/* Highlight Quote Box */}
              <div className="news-drawer-callout">
                <Sparkles size={24} className="callout-icon" />
                <div>
                  <h4>Ghé thăm Workshop Tò He Ngựa Hé</h4>
                  <p>
                    Đăng ký ngay để trực tiếp trải nghiệm nặn tò he dân gian, thưởng trà cà phê và tự tay sáng tạo tác phẩm mang về.
                  </p>
                  <a
                    href="#register"
                    className="btn-drawer-register"
                    onClick={() => {
                      setReadingPost(null);
                      const regElem = document.getElementById('register');
                      if (regElem) regElem.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    <span>Đăng ký tham gia ngay</span>
                    <ArrowRight size={16} />
                  </a>
                </div>
              </div>

              {/* Drawer Navigation Footer (Previous / Next Article) */}
              <div className="news-drawer-nav-footer">
                <button
                  type="button"
                  className="news-drawer-nav-btn prev"
                  onClick={() => handleNavDrawer('prev')}
                  disabled={filteredPosts.findIndex((p) => p.id === readingPost.id) <= 0}
                >
                  <ChevronLeft size={18} />
                  <span>Bài trước</span>
                </button>

                <button
                  type="button"
                  className="news-drawer-nav-btn next"
                  onClick={() => handleNavDrawer('next')}
                  disabled={filteredPosts.findIndex((p) => p.id === readingPost.id) >= filteredPosts.length - 1}
                >
                  <span>Bài tiếp theo</span>
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
