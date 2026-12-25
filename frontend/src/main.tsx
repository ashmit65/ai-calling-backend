import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { BookOpen, LogOut, Mic, Phone, Trash2, Upload, Activity } from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import './styles.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:3000';
type User = { id: string; email: string; name?: string; role: string; clientId: string };
type AuthValue = { user: User | null; token: string; login: (email: string, password: string) => Promise<void>; logout: () => void };
const AuthContext = createContext<AuthValue | null>(null);
const useAuth = () => useContext(AuthContext)!;

function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState(localStorage.getItem('accessToken') || '');
  const [user, setUser] = useState<User | null>(() => { try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; } });
  const login = async (email: string, password: string) => { const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }); const data = await res.json(); if (!res.ok) throw new Error(data.message || 'Login failed'); localStorage.setItem('accessToken', data.accessToken); localStorage.setItem('user', JSON.stringify(data.user)); localStorage.setItem('clientId', data.user.clientId); setToken(data.accessToken); setUser(data.user); };
  const logout = () => { localStorage.clear(); setToken(''); setUser(null); };
  return <AuthContext.Provider value={{ user, token, login, logout }}>{children}</AuthContext.Provider>;
}

function Login() { const { login } = useAuth(); const nav = useNavigate(); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const submit = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setError(''); try { await login(email, password); nav('/'); } catch (e) { setError(e instanceof Error ? e.message : 'Login failed'); } finally { setBusy(false); } }; return <main className="login-page"><form className="login-card" onSubmit={submit}><div className="logo">V</div><h1>Welcome to VoxAI</h1><p>Sign in to manage your support agent.</p><label>Email<input value={email} onChange={e => setEmail(e.target.value)} type="email" required /></label><label>Password<input value={password} onChange={e => setPassword(e.target.value)} type="password" required /></label>{error && <div className="error">{error}</div>}<button disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button></form></main>; }

function Protected({ children }: { children: React.ReactNode }) { const { token } = useAuth(); return token ? <>{children}</> : <Navigate to="/login" replace />; }
function Layout() { const { user, logout } = useAuth(); return <div className="app"><aside><div className="brand">Vox<span>AI</span></div><nav><NavLink to="/"><Activity size={18}/> Live Call</NavLink><NavLink to="/knowledge"><BookOpen size={18}/> Knowledge Base</NavLink></nav><button className="logout" onClick={logout}><LogOut size={17}/> Logout</button></aside><main className="content"><header><div><strong>{user?.name || user?.email}</strong><small>{user?.role}</small></div><span className="client-pill">Client workspace</span></header><Routes><Route path="/" element={<CallPage/>}/><Route path="/knowledge" element={<KnowledgePage/>}/></Routes></main></div>; }

function CallPage() {
  const { token } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [messages, setMessages] = useState<{ text: string; from: 'user' | 'ai' }[]>([]);
  const [status, setStatus] = useState('Offline');
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [ttsMode, setTtsMode] = useState('browser');
  const ttsModeRef = useRef('browser');
  const speak = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const chunks = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
    const speakChunk = (index: number) => {
      if (index >= chunks.length) return;
      const utterance = new SpeechSynthesisUtterance(chunks[index].trim().slice(0, 240));
      const voices = window.speechSynthesis.getVoices();
      if (voices.length) utterance.voice = voices.find(v => v.lang.startsWith('en')) || voices[0];
      utterance.onend = () => speakChunk(index + 1);
      window.speechSynthesis.speak(utterance);
    };
    const voices = window.speechSynthesis.getVoices();
    if (voices.length) speakChunk(0); else window.speechSynthesis.onvoiceschanged = () => speakChunk(0);
  };
  useEffect(() => {
    const s = io(API, { auth: { token } }); setSocket(s);
    s.on('tts-mode', (mode: string) => { ttsModeRef.current = mode; setTtsMode(mode); });
    s.on('connect', () => { setStatus('Online'); setError(''); }); s.on('disconnect', () => setStatus('Offline')); s.on('connect_error', (err: Error) => { setStatus('Connection error'); setError(err.message); window.alert(`Connection error: ${err.message}`); });
    s.on('user-text', (text: string) => { setMessages(m => [...m, { text, from: 'user' }]); setProcessing(false); });
    s.on('ai-text', (text: string) => { setMessages(m => [...m, { text, from: 'ai' }]); setProcessing(false); if (ttsModeRef.current === 'browser') speak(text); });
    s.on('audio-error', (details: { message?: string }) => { setProcessing(false); setStatus('Error'); const message = details?.message || 'The backend could not process the audio.'; setError(message); window.alert(message); });
    s.on('audio-echo', (data: ArrayBuffer | Uint8Array) => { const audio = new Audio(URL.createObjectURL(new Blob([data as BlobPart], { type: 'audio/mpeg' }))); audio.onended = () => { setProcessing(false); setStatus('Online'); }; audio.play().catch(() => setProcessing(false)); });
    return () => { s.disconnect(); };
  }, [token]);
  const startCall = async () => {
    if (!socket || recording || processing) return;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream); const chunks: Blob[] = [];
      recorder.ondataavailable = event => chunks.push(event.data);
      recorder.onstop = async () => { stream.getTracks().forEach(track => track.stop()); setRecording(false); setProcessing(true); const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }); socket.emit('audio', { audio: await blob.arrayBuffer(), mimeType: blob.type }); };
      recorder.start(); setRecording(true); setStatus('Listening'); window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 5000);
    } catch { setStatus('Microphone denied'); }
  };
  return <section><div className="page-title"><div><h1>Live Call</h1><p>Test your authenticated client support agent.</p></div><span className={`status ${status === 'Online' ? 'online' : ''}`}>{status}</span></div><div className="call-card"><div className="agent"><div className="avatar">AI</div><div><h2>Support Agent</h2><span>Ready to receive speech</span></div></div><div className="messages">{messages.length === 0 ? <div className="empty">Start a call to begin the conversation.</div> : messages.map((m, i) => <div key={i} className={`message ${m.from}`}>{m.text}</div>)}</div><button className="primary call" onClick={startCall} disabled={recording || processing || status !== 'Online'}><Mic size={19}/> {recording ? 'Listening for 5 seconds...' : processing ? 'Processing...' : 'Start Call'}</button></div></section>;
}

async function api(token: string, path: string, options: RequestInit = {}) { const res = await fetch(`${API}${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(options.headers || {}) } }); const data = await res.json(); if (!res.ok) throw new Error(data.message || 'Request failed'); return data; }
function KnowledgePage() { const { token, user } = useAuth(); const [docs, setDocs] = useState<any[]>([]); const [title, setTitle] = useState(''); const [content, setContent] = useState(''); const [message, setMessage] = useState(''); const path = `/clients/${user?.clientId}/knowledge`; const load = async () => { try { setDocs(await api(token, path)); } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not load documents'); } }; useEffect(() => { load(); }, [user?.clientId]); const file = async (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) { setTitle(f.name); setContent(await f.text()); } }; const upload = async (e: React.FormEvent) => { e.preventDefault(); try { setMessage('Uploading...'); await api(token, path, { method: 'POST', body: JSON.stringify({ title: title || 'Support Knowledge', content }) }); setTitle(''); setContent(''); setMessage('Uploaded successfully'); load(); } catch (e) { setMessage(e instanceof Error ? e.message : 'Upload failed'); } }; const remove = async (id: string) => { if (confirm('Delete this document?')) { await api(token, `${path}/${id}`, { method: 'DELETE' }); load(); } }; return <section><div className="page-title"><div><h1>Knowledge Base</h1><p>Manage the information your AI agent is allowed to use.</p></div></div><div className="knowledge-grid"><form className="panel" onSubmit={upload}><h2>Upload knowledge</h2><p>Upload a text, Markdown, or JSON FAQ file.</p><input type="file" accept=".txt,.md,.json" onChange={file}/><input placeholder="Document title" value={title} onChange={e => setTitle(e.target.value)}/><textarea placeholder={'Question: What are your opening hours?\nAnswer: ...'} value={content} onChange={e => setContent(e.target.value)} required/><button className="primary"><Upload size={17}/> Upload</button>{message && <div className="hint">{message}</div>}</form><div className="panel"><h2>Your documents</h2>{docs.length === 0 ? <div className="empty">No knowledge uploaded yet.</div> : docs.map(doc => <div className="doc" key={doc.id}><div><strong>{doc.title}</strong><small>{doc._count?.chunks || 0} chunks</small></div><button onClick={() => remove(doc.id)} className="icon-danger"><Trash2 size={17}/></button></div>)}</div></div></section>; }

function App() { return <BrowserRouter><AuthProvider><Routes><Route path="/login" element={<Login/>}/><Route path="*" element={<Protected><Layout/></Protected>}/></Routes></AuthProvider></BrowserRouter>; }
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
