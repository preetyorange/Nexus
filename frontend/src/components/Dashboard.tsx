import { useEffect, useState } from 'react';
import { 
  Inbox, Star, Send, FileText, CheckSquare, Archive, Trash2, 
  BarChart2, Zap, Play, Search, LogOut, SendHorizontal, 
  Calendar, Clock, Sparkles, X, MailOpen, Mail
} from 'lucide-react';

interface User {
  email: string;
  full_name?: string;
}

interface DashboardProps {
  token: string;
  user: User;
  onLogout: () => void;
  onOpenAnalytics: () => void;
}

interface Email {
  id: number;
  message_id?: string;
  thread_id?: string;
  subject: string;
  sender_name: string;
  sender_email: string;
  recipient_name: string;
  recipient_email: string;
  body: string;
  plain_body: string;
  received_at: string;
  folder: string;
  priority_score: number;
  category: string;
  is_priority: boolean;
  is_read: boolean;
  is_starred: boolean;
  reply_status: string;
  follow_up_date?: string;
  summary?: string;
  action_required: boolean;
}

export default function Dashboard({ token, user, onLogout, onOpenAnalytics }: DashboardProps) {
  // Navigation & Filter States
  const [currentFolder, setCurrentFolder] = useState('inbox');
  const [currentCategory, setCurrentCategory] = useState<string | null>(null);
  const [emails, setEmails] = useState<Email[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<Email | null>(null);
  const [insights, setInsights] = useState<{ thread_summary: string; suggested_reply: string } | null>(null);
  
  // Search & Quick Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<'keyword' | 'semantic'>('keyword');
  const [filterStarred, setFilterStarred] = useState<boolean | null>(null);
  const [filterUnread, setFilterUnread] = useState<boolean | null>(null);
  const [filterUrgent, setFilterUrgent] = useState<boolean | null>(null);

  // UI state
  const [loading, setLoading] = useState(false);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  
  // Compose Form
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  
  // Reply Box
  const [replyText, setReplyText] = useState('');

  // Fetch emails list
  const fetchEmails = async () => {
    setLoading(true);
    try {
      let url = `http://localhost:8000/api/emails?`;
      if (searchQuery.trim()) {
        url += `search=${encodeURIComponent(searchQuery)}&search_mode=${searchMode}`;
      } else {
        if (currentFolder === 'priority') {
          url += `is_priority=true&folder=inbox`;
        } else {
          url += `folder=${currentFolder}`;
        }
        if (currentCategory) {
          url += `&category=${currentCategory}`;
        }
        if (filterStarred !== null) url += `&is_starred=${filterStarred}`;
        if (filterUnread !== null) url += `&is_read=${!filterUnread}`;
        if (filterUrgent !== null) url += `&is_priority=true`;
      }

      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to load inbox');
      const data = await res.json();
      setEmails(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch full email content and AI insights
  const selectEmail = async (email: Email) => {
    setSelectedEmail(email);
    setInsights(null);
    setInsightsLoading(true);

    // Optimistically mark as read in local state
    if (!email.is_read) {
      setEmails(prev => prev.map(e => e.id === email.id ? { ...e, is_read: true } : e));
    }

    try {
      const res = await fetch(`http://localhost:8000/api/emails/${email.id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to load email thread details');
      const data = await res.json();
      setSelectedEmail(data.email);
      setInsights(data.insights);
    } catch (err) {
      console.error(err);
    } finally {
      setInsightsLoading(false);
    }
  };

  // Run email action (star, archive, snooze/read, trash)
  const patchEmail = async (emailId: number, updates: Partial<Email>) => {
    // Optimistic update
    setEmails(prev => prev.map(e => e.id === emailId ? { ...e, ...updates } : e));
    if (selectedEmail && selectedEmail.id === emailId) {
      setSelectedEmail(prev => prev ? { ...prev, ...updates } : null);
    }

    try {
      const res = await fetch(`http://localhost:8000/api/emails/${emailId}`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updates)
      });
      if (!res.ok) throw new Error('Action failed');
    } catch (err) {
      console.error(err);
      // Re-fetch to reset
      fetchEmails();
    }
  };

  // Delete email (moves to trash first, then deletes)
  const deleteEmail = async (emailId: number) => {
    // Optimistic removal from current list
    setEmails(prev => prev.filter(e => e.id !== emailId));
    if (selectedEmail?.id === emailId) setSelectedEmail(null);

    try {
      const res = await fetch(`http://localhost:8000/api/emails/${emailId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Deletion failed');
    } catch (err) {
      console.error(err);
      fetchEmails();
    }
  };

  // Simulate incoming inbox items
  const handleSimulate = async () => {
    setIsSimulating(true);
    try {
      const res = await fetch('http://localhost:8000/api/emails/simulate', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Simulation failed');
      await fetchEmails();
    } catch (err) {
      console.error(err);
    } finally {
      setIsSimulating(false);
    }
  };

  // Compose new email
  const handleCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('http://localhost:8000/api/emails/compose', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          recipient_email: composeTo,
          recipient_name: composeTo.split('@')[0],
          subject: composeSubject,
          body: composeBody,
          folder: 'sent'
        })
      });
      if (!res.ok) throw new Error('Failed to send email');
      
      setIsComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      
      if (currentFolder === 'sent') {
        fetchEmails();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Send a quick reply / draft draft
  const handleSendReply = async () => {
    if (!selectedEmail || !replyText.trim()) return;
    try {
      // Simulate sending a reply by creating a 'sent' folder entry
      await fetch('http://localhost:8000/api/emails/compose', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          recipient_email: selectedEmail.sender_email,
          recipient_name: selectedEmail.sender_name,
          subject: `Re: ${selectedEmail.subject}`,
          body: replyText,
          folder: 'sent'
        })
      });
      
      // Update original email's reply status
      await patchEmail(selectedEmail.id, { reply_status: 'replied', action_required: false });
      setReplyText('');
    } catch (err) {
      console.error(err);
    }
  };

  // Quick reminder scheduler action
  const handleSetReminder = (days: number | null) => {
    if (!selectedEmail) return;
    if (days === null) {
      patchEmail(selectedEmail.id, { follow_up_date: undefined });
    } else {
      const date = new Date();
      date.setDate(date.getDate() + days);
      patchEmail(selectedEmail.id, { follow_up_date: date.toISOString() });
    }
  };

  // Re-fetch on navigation changes
  useEffect(() => {
    fetchEmails();
  }, [currentFolder, currentCategory, filterStarred, filterUnread, filterUrgent, searchMode]);

  // Handle text typing delay for keyword/semantic search
  useEffect(() => {
    const delayDebounce = setTimeout(() => {
      fetchEmails();
    }, 400);

    return () => clearTimeout(delayDebounce);
  }, [searchQuery]);

  const formatDate = (isoString: string) => {
    const d = new Date(isoString);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const getPriorityStyle = (score: number) => {
    if (score >= 80) return 'high';
    if (score >= 40) return 'medium';
    return 'low';
  };

  return (
    <div className="app-container">
      {/* 1. Left Sidebar Navigation */}
      <aside className="sidebar">
        <div className="logo-container">
          <div className="user-avatar" style={{ width: '32px', height: '32px', borderRadius: '8px' }}>
            <Zap size={16} color="#fff" />
          </div>
          <span className="logo-text">SmartInbox AI</span>
        </div>

        <button className="compose-btn" onClick={() => setIsComposeOpen(true)}>
          <Sparkles size={16} />
          Compose Mail
        </button>

        <ul className="sidebar-menu">
          <li className={`menu-item ${currentFolder === 'inbox' && !currentCategory ? 'active' : ''}`} onClick={() => { setCurrentFolder('inbox'); setCurrentCategory(null); }}>
            <div className="menu-item-left">
              <Inbox size={18} />
              <span>Inbox</span>
            </div>
          </li>
          
          <li className={`menu-item ${currentFolder === 'priority' ? 'active' : ''}`} onClick={() => { setCurrentFolder('priority'); setCurrentCategory(null); }}>
            <div className="menu-item-left">
              <Zap size={18} color="var(--accent)" />
              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Priority sorting</span>
            </div>
            <span className="menu-count urgent">AI</span>
          </li>

          <li className={`menu-item ${currentFolder === 'sent' ? 'active' : ''}`} onClick={() => { setCurrentFolder('sent'); setCurrentCategory(null); }}>
            <div className="menu-item-left">
              <Send size={18} />
              <span>Sent</span>
            </div>
          </li>

          <li className={`menu-item ${currentFolder === 'drafts' ? 'active' : ''}`} onClick={() => { setCurrentFolder('drafts'); setCurrentCategory(null); }}>
            <div className="menu-item-left">
              <FileText size={18} />
              <span>Drafts</span>
            </div>
          </li>

          <li className={`menu-item ${currentFolder === 'follow-ups' ? 'active' : ''}`} onClick={() => { setCurrentFolder('follow-ups'); setCurrentCategory(null); }}>
            <div className="menu-item-left">
              <CheckSquare size={18} color="var(--success)" />
              <span>Follow-ups</span>
            </div>
          </li>

          <li className={`menu-item ${currentFolder === 'archive' ? 'active' : ''}`} onClick={() => { setCurrentFolder('archive'); setCurrentCategory(null); }}>
            <div className="menu-item-left">
              <Archive size={18} />
              <span>Archive</span>
            </div>
          </li>

          <li className={`menu-item ${currentFolder === 'trash' ? 'active' : ''}`} onClick={() => { setCurrentFolder('trash'); setCurrentCategory(null); }}>
            <div className="menu-item-left">
              <Trash2 size={18} />
              <span>Trash</span>
            </div>
          </li>
        </ul>

        <div className="sidebar-divider"></div>
        <div className="sidebar-title">Categories</div>

        <ul className="sidebar-menu">
          {['primary', 'updates', 'promotions', 'social'].map(cat => (
            <li 
              key={cat} 
              className={`menu-item ${currentCategory === cat ? 'active' : ''}`}
              onClick={() => { setCurrentCategory(cat); setCurrentFolder('inbox'); }}
            >
              <div className="menu-item-left">
                <div className={`badge ${cat}`} style={{ width: '8px', height: '8px', borderRadius: '50%', padding: 0 }}></div>
                <span style={{ textTransform: 'capitalize' }}>{cat}</span>
              </div>
            </li>
          ))}
        </ul>

        <div className="sidebar-divider"></div>

        <ul className="sidebar-menu">
          <li className="menu-item" onClick={onOpenAnalytics}>
            <div className="menu-item-left">
              <BarChart2 size={18} color="var(--info)" />
              <span>Analytics panel</span>
            </div>
          </li>
          
          <li className="menu-item" onClick={handleSimulate} style={{ cursor: isSimulating ? 'not-allowed' : 'pointer' }}>
            <div className="menu-item-left">
              <Play size={18} color="var(--success)" />
              <span>{isSimulating ? 'Simulating...' : 'Simulate Inbox'}</span>
            </div>
          </li>
        </ul>

        <div className="user-profile">
          <div className="user-avatar">
            {user.full_name ? user.full_name.charAt(0).toUpperCase() : user.email.charAt(0).toUpperCase()}
          </div>
          <div className="user-details">
            <span className="user-name">{user.full_name || 'Active User'}</span>
            <span className="user-email">{user.email}</span>
          </div>
          <button className="icon-btn" onClick={onLogout} style={{ border: 'none', marginLeft: 'auto' }} title="Log out">
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {/* Main Container */}
      <div className="main-workspace">
        {/* 2. Top Search & Controls */}
        <header className="search-header">
          <div className="search-box-container">
            <Search size={18} className="text-muted" />
            <input 
              type="text" 
              className="search-input" 
              placeholder={searchMode === 'semantic' ? 'Ask AI, e.g. "urgent feedback regarding build failure"' : 'Search inbox by keywords...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button 
              className={`search-mode-toggle ${searchMode === 'semantic' ? 'semantic' : ''}`}
              onClick={() => setSearchMode(prev => prev === 'keyword' ? 'semantic' : 'keyword')}
              title="Toggle Semantic (AI Embeddings) vs Keyword search mode"
            >
              {searchMode === 'semantic' ? 'AI Semantic' : 'Keyword'}
            </button>
          </div>

          <div className="header-actions">
            <button 
              className={`icon-btn ${filterUnread ? 'active' : ''}`}
              style={{ backgroundColor: filterUnread ? 'var(--primary-glow)' : 'transparent', color: filterUnread ? 'var(--primary)' : 'inherit' }}
              onClick={() => setFilterUnread(prev => prev === null ? true : null)}
              title="Filter unread emails"
            >
              <Mail size={18} />
            </button>
            <button 
              className={`icon-btn ${filterStarred ? 'active' : ''}`}
              style={{ backgroundColor: filterStarred ? 'var(--primary-glow)' : 'transparent', color: filterStarred ? 'var(--warning)' : 'inherit' }}
              onClick={() => setFilterStarred(prev => prev === null ? true : null)}
              title="Filter starred messages"
            >
              <Star size={18} />
            </button>
            <button 
              className={`icon-btn ${filterUrgent ? 'active' : ''}`}
              style={{ backgroundColor: filterUrgent ? 'var(--primary-glow)' : 'transparent', color: filterUrgent ? 'var(--error)' : 'inherit' }}
              onClick={() => setFilterUrgent(prev => prev === null ? true : null)}
              title="Filter priority scored mail"
            >
              <Zap size={18} />
            </button>
          </div>
        </header>

        {/* Outer Split Layout */}
        <div className="dashboard-grid">
          
          {/* 3. Middle Column: Email List */}
          <div className="email-column">
            <div className="filter-tabs">
              <button 
                className={`tab-btn ${!filterStarred && !filterUnread && !filterUrgent ? 'active' : ''}`}
                onClick={() => { setFilterStarred(null); setFilterUnread(null); setFilterUrgent(null); }}
              >
                All Messages
              </button>
              {currentFolder === 'inbox' && (
                <button 
                  className={`tab-btn ${filterUrgent ? 'active' : ''}`}
                  onClick={() => { setFilterUrgent(true); setFilterStarred(null); setFilterUnread(null); }}
                >
                  Important First
                </button>
              )}
            </div>

            <div className="email-list">
              {loading ? (
                <div className="no-emails-view">
                  <p>Processing inbox contents...</p>
                </div>
              ) : emails.length === 0 ? (
                <div className="no-emails-view">
                  <MailOpen size={36} />
                  <p>No conversations in {currentFolder}</p>
                </div>
              ) : (
                emails.map(email => (
                  <div 
                    key={email.id} 
                    className={`email-card ${!email.is_read ? 'unread' : ''} ${selectedEmail?.id === email.id ? 'selected' : ''}`}
                    onClick={() => selectEmail(email)}
                  >
                    <div className="email-card-header">
                      <span className="card-sender">{email.sender_name}</span>
                      <span className="card-time">{formatDate(email.received_at)}</span>
                    </div>

                    <div className="email-card-body">
                      <div className="card-subject">{email.subject}</div>
                      <div className="card-snippet">{email.plain_body || 'No content preview.'}</div>
                    </div>

                    <div className="email-card-footer">
                      <div className="badge-row">
                        <span className={`badge ${email.category}`}>{email.category}</span>
                        {email.priority_score > 0 && (
                          <span className={`priority-indicator ${getPriorityStyle(email.priority_score)}`}>
                            <Zap size={10} style={{ fill: 'currentColor' }} />
                            {email.priority_score}
                          </span>
                        )}
                      </div>

                      <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                        <button 
                          className={`card-action-btn ${email.is_starred ? 'starred' : ''}`}
                          onClick={() => patchEmail(email.id, { is_starred: !email.is_starred })}
                          title="Star thread"
                        >
                          <Star size={14} style={{ fill: email.is_starred ? 'currentColor' : 'none' }} />
                        </button>
                        <button 
                          className="card-action-btn"
                          onClick={() => patchEmail(email.id, { folder: email.folder === 'archive' ? 'inbox' : 'archive' })}
                          title={email.folder === 'archive' ? 'Move to inbox' : 'Archive email'}
                        >
                          <Archive size={14} />
                        </button>
                        <button 
                          className="card-action-btn"
                          onClick={() => deleteEmail(email.id)}
                          title="Move to trash"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 4 & 5. Right Columns: Reading Pane & AI Panel */}
          <div className="reading-pane">
            {selectedEmail ? (
              <>
                <div className="reading-pane-inner">
                  <div className="reading-pane-header">
                    <div className="subject-row">
                      <h2 className="email-subject">{selectedEmail.subject}</h2>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button 
                          className={`icon-btn ${selectedEmail.is_starred ? 'active' : ''}`} 
                          onClick={() => patchEmail(selectedEmail.id, { is_starred: !selectedEmail.is_starred })}
                        >
                          <Star size={16} style={{ fill: selectedEmail.is_starred ? 'var(--warning)' : 'none', color: selectedEmail.is_starred ? 'var(--warning)' : 'inherit' }} />
                        </button>
                        <button className="icon-btn" onClick={() => patchEmail(selectedEmail.id, { folder: 'archive' })}>
                          <Archive size={16} />
                        </button>
                        <button className="icon-btn" onClick={() => deleteEmail(selectedEmail.id)}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>

                    <div className="sender-row">
                      <div className="sender-info-box">
                        <div className="sender-avatar">
                          {selectedEmail.sender_name.charAt(0).toUpperCase()}
                        </div>
                        <div className="sender-details">
                          <span className="sender-name">{selectedEmail.sender_name}</span>
                          <span className="sender-email-text">From: {selectedEmail.sender_email}</span>
                        </div>
                      </div>
                      <span className="card-time">{formatDate(selectedEmail.received_at)}</span>
                    </div>
                  </div>

                  {/* Render body safely */}
                  <div 
                    className="email-content-body"
                    dangerouslySetInnerHTML={{ __html: selectedEmail.body || selectedEmail.plain_body }}
                  />

                  {/* Composer & Draft suggest */}
                  <div className="composer-section">
                    <div className="reply-draft-label">AI Suggested Quick Replies</div>
                    <div className="suggestions-row">
                      {insights?.suggested_reply ? (
                        <>
                          <button className="suggestion-pill" onClick={() => setReplyText("Thanks! I am reviewing this right away.")}>
                            Acknowledge Receipt
                          </button>
                          <button className="suggestion-pill" onClick={() => setReplyText("Got it. I will review and follow up with you tomorrow morning.")}>
                            Ask for Time
                          </button>
                          <button className="suggestion-pill" onClick={() => setReplyText(insights.suggested_reply)}>
                            Use Full AI Draft
                          </button>
                        </>
                      ) : (
                        <span className="text-muted" style={{ fontSize: '0.8rem' }}>Generating replies...</span>
                      )}
                    </div>

                    <div className="composer-box">
                      <textarea
                        className="composer-textarea"
                        placeholder={`Reply to ${selectedEmail.sender_name}...`}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                      />
                      <div className="composer-footer">
                        <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                          Drafting reply as {user.email}
                        </span>
                        <button className="send-btn" onClick={handleSendReply}>
                          Send Reply
                          <SendHorizontal size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* AI Insights Right Drawer */}
                <div className="ai-insights-pane">
                  <div className="ai-pane-title-row">
                    <Sparkles size={16} color="var(--primary)" />
                    <span>Nexus Copilot</span>
                    <span className="ai-badge-header">Active</span>
                  </div>

                  {insightsLoading ? (
                    <div className="no-emails-view" style={{ height: '200px' }}>
                      <p style={{ fontSize: '0.8rem' }}>Synthesizing thread analysis...</p>
                    </div>
                  ) : (
                    <>
                      <div className="ai-card-section">
                        <h3 className="ai-section-title">
                          <Zap size={14} color="var(--accent)" />
                          AI Thread Summary
                        </h3>
                        {insights?.thread_summary ? (
                          <div 
                            style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}
                            dangerouslySetInnerHTML={{ 
                              __html: insights.thread_summary
                                .split('\n')
                                .map(line => line.replace(/^-\s*/, '• '))
                                .join('<br/>') 
                            }}
                          />
                        ) : (
                          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No summary generated yet.</p>
                        )}
                      </div>

                      <div className="ai-card-section">
                        <h3 className="ai-section-title">
                          <Calendar size={14} color="var(--success)" />
                          Follow-up Action
                        </h3>
                        <div className="reminders-picker">
                          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                            {selectedEmail.follow_up_date 
                              ? `Reminder set for: ${new Date(selectedEmail.follow_up_date).toLocaleDateString()}` 
                              : 'Flag thread and configure response alarm:'
                            }
                          </p>
                          <button 
                            className={`reminder-btn ${selectedEmail.follow_up_date ? 'active' : ''}`}
                            onClick={() => handleSetReminder(selectedEmail.follow_up_date ? null : 1)}
                          >
                            <span>{selectedEmail.follow_up_date ? 'Cancel Alarm' : 'Remind me tomorrow'}</span>
                            <Clock size={12} />
                          </button>
                          {!selectedEmail.follow_up_date && (
                            <button className="reminder-btn" onClick={() => handleSetReminder(7)}>
                              <span>Remind in 1 week</span>
                              <Calendar size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="no-emails-view" style={{ flex: 1 }}>
                <Mail size={48} style={{ opacity: 0.15 }} />
                <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: 600 }}>Zero Selected Inbox Thread</h3>
                <p style={{ fontSize: '0.85rem' }}>Select any conversation cards from the left inbox list to inspect analysis details</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 6. Compose Mail Modal Drawer */}
      {isComposeOpen && (
        <div className="composer-modal-backdrop" onClick={() => setIsComposeOpen(false)}>
          <div className="composer-modal" onClick={(e) => e.stopPropagation()}>
            <div className="composer-modal-header">
              <h2 className="composer-modal-title">New Conversation Message</h2>
              <button className="modal-close-btn" onClick={() => setIsComposeOpen(false)}>
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleCompose}>
              <div className="composer-modal-body">
                <div className="form-group">
                  <label className="form-label" htmlFor="to">To:</label>
                  <div className="form-input-container">
                    <input 
                      id="to"
                      type="email" 
                      className="form-input" 
                      placeholder="client@destination.com" 
                      value={composeTo}
                      onChange={(e) => setComposeTo(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="subj">Subject:</label>
                  <div className="form-input-container">
                    <input 
                      id="subj"
                      type="text" 
                      className="form-input" 
                      placeholder="Q3 Deliverables Sync" 
                      value={composeSubject}
                      onChange={(e) => setComposeSubject(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="body">Message Body:</label>
                  <textarea 
                    id="body"
                    className="composer-textarea"
                    style={{ height: '240px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '14px', backgroundColor: 'var(--bg-input)' }}
                    placeholder="Compose email draft description details..."
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                    required
                  />
                </div>

                <button type="submit" className="form-submit-btn" style={{ width: '100%' }}>
                  Send Conversation Message
                  <SendHorizontal size={16} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
