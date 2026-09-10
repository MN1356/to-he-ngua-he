import React, { useState, useEffect } from 'react'
import { supabase } from './supabaseClient'
import { Mail, Lock, LogIn, LogOut, CheckCircle2, AlertCircle } from 'lucide-react'

export default function Login() {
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
    } catch (error) {
      setErrorMsg(error.message || 'Đăng nhập thất bại!')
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

  // Khi đã đăng nhập, App.jsx sẽ tự động hiển thị Admin DataManager
  if (user) {
    return null;
  }

  // Giao diện Form Đăng nhập
  return (
    <div className="login-container">
      <div className="login-header">
        <div className="logo-badge">
          <LogIn size={26} />
        </div>
        <h1>Đăng nhập</h1>
        <p>Hệ thống xác thực Supabase Auth</p>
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
        <span className="status-dot"></span>
        <span>Kết nối Supabase qua .env</span>
      </div>
    </div>
  )
}
