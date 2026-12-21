import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{
          minHeight: '100vh', background: 'var(--canvas, #F6F7F4)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24
        }}>
          <div style={{
            background: '#FFFFFF', border: '1px solid #DCE4E1', borderRadius: 8,
            padding: 28, maxWidth: 440, width: '100%'
          }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: '#A84638', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>
              Application Error
            </div>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#15262B', marginBottom: 8 }}>
              Something went wrong rendering this screen
            </h2>
            <p style={{ fontSize: 13, color: '#637276', marginBottom: 16, wordBreak: 'break-word' }}>
              {this.state.error.message || 'Unexpected error'}
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  padding: '8px 16px', borderRadius: 6, border: 'none',
                  background: '#347F88', color: '#FFFFFF', fontSize: 13, fontWeight: 600, cursor: 'pointer'
                }}
              >
                Reload App
              </button>
              <button
                type="button"
                onClick={() => { window.location.href = '/' }}
                style={{
                  padding: '8px 14px', borderRadius: 6, border: '1px solid #DCE4E1',
                  background: '#FFFFFF', color: '#15262B', fontSize: 13, fontWeight: 500, cursor: 'pointer'
                }}
              >
                Go Home
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
