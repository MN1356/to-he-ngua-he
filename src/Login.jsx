import React, { useState, useEffect } from 'react'
import { supabase } from './supabaseClient'
import { Mail, Lock, LogIn, CheckCircle2, AlertCircle, X, ArrowLeft } from 'lucide-react'

export default function Login({ onSuccess, onClose, onBack }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [user, setUser] = useState(null)

  // Kiểm tra phiên đăng nhập hiện tại
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })

    return () => subscription.unsubscribe()
  }, [])

  // Xử lý Đăng nhập
  const handleSignIn = async (e) => {
    e.preventDefault()
    if (!email || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ Email và Mật khẩu!')
      return
    }

    try {
      setLoading(true)
      setErrorMsg('')
      setSuccessMsg('')

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) throw error
      setSuccessMsg('Đăng nhập thành công!')
      if (onSuccess) {
        setTimeout(() => onSuccess(data?.session || data), 400);
      }
    } catch (error) {
      let msg = error.message || 'Đăng nhập thất bại!';
      if (msg.includes('Invalid login credentials')) {
        msg = 'Email hoặc mật khẩu không chính xác!';
      } else if (msg.includes('Email not confirmed')) {
        msg = 'Email chưa được xác thực! Vui lòng kiểm tra hộp thư.';
      }
      setErrorMsg(msg);
    } finally {
      setLoading(false)
    }
  }

  // Xử lý Đăng xuất
  const handleSignOut = async () => {
    setLoading(true)
    await supabase.auth.signOut()
    setLoading(false)
  }

  // Giao diện Form Đăng nhập
  return (
    <div className="login-container" style={{ position: 'relative' }}>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '1rem',
            right: '1rem',
            background: 'rgba(255, 255, 255, 0.08)',
            border: 'none',
            color: 'var(--text-muted)',
            borderRadius: 'var(--radius-circle, 50%)',
            width: '32px',
            height: '32px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            zIndex: 10
          }}
          title="Đóng"
        >
          <X size={18} />
        </button>
      )}

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            fontSize: '0.85rem',
            cursor: 'pointer',
            marginBottom: '1rem'
          }}
        >
          <ArrowLeft size={16} />
          <span>Về trang chủ</span>
        </button>
      )}

      <div className="login-header">
        <div className="logo-badge">
          <LogIn size={26} />
        </div>
        <h1>Đăng nhập</h1>
        <p>Hệ thống quản lý dữ liệu Tò He Ngựa Hé</p>
      </div>

      {errorMsg && (
        <div className="alert alert-error">
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="alert alert-success">
          <CheckCircle2 size={18} />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSignIn}>
        <div className="form-group">
          <label htmlFor="email">Email</label>
          <div className="input-wrapper">
            <Mail className="input-icon" size={18} />
            <input
              id="email"
              type="email"
              placeholder="example@gmail.com"
              className="form-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="password">Mật khẩu</label>
          <div className="input-wrapper">
            <Lock className="input-icon" size={18} />
            <input
              id="password"
              type="password"
              placeholder="••••••••"
              className="form-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
        </div>

        <button type="submit" className="submit-btn" disabled={loading}>
          <LogIn size={18} />
          {loading ? 'Đang xử lý...' : 'Đăng nhập'}
        </button>
      </form>

      <div className="env-status-badge">
        <span>Vui lòng liên hệ quản trị viên nếu gặp vấn đề về tài khoản</span>
      </div>
    </div>
  )
}
