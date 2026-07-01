import { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { ArrowLeft, RefreshCw, Star, CheckCircle, Clock, Mail } from 'lucide-react';

interface AnalyticsProps {
  token: string;
  onBack: () => void;
}

export default function Analytics({ token, onBack }: AnalyticsProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('http://localhost:8000/api/analytics', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error('Failed to fetch analytics');
      const stats = await res.json();
      setData(stats);
    } catch (err: any) {
      setError(err.message || 'Error loading metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  if (loading) {
    return (
      <div className="analytics-container" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <p className="text-secondary">Analyzing inbox metrics...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="analytics-container" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <p className="text-danger">Failed to load analytics: {error}</p>
        <button className="compose-btn" onClick={fetchAnalytics}>Retry</button>
      </div>
    );
  }

  return (
    <div className="analytics-container">
      <div className="analytics-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <button className="icon-btn" onClick={onBack}>
            <ArrowLeft size={18} />
          </button>
          <h1 className="analytics-title">Inbox Insights</h1>
        </div>
        <button className="icon-btn" onClick={fetchAnalytics} title="Refresh metrics">
          <RefreshCw size={18} />
        </button>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-card-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Mail size={14} /> Total Emails
          </div>
          <div className="stat-card-value">{data.total_emails}</div>
          <div className="stat-card-footer">Processed by Nexus AI</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Star size={14} color="#f59e0b" /> Priority Emails
          </div>
          <div className="stat-card-value">
            {data.priority_emails_count}{' '}
            <span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}>
              ({data.total_emails ? Math.round((data.priority_emails_count / data.total_emails) * 100) : 0}%)
            </span>
          </div>
          <div className="stat-card-footer">
            Avg Priority: <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{data.average_priority_score}</span>/100
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <CheckCircle size={14} color="#10b981" /> Action Items Pending
          </div>
          <div className="stat-card-value">{data.action_items.pending}</div>
          <div className="stat-card-footer">
            Resolved: <span className="trend-up">{data.action_items.resolved}</span> / {data.action_items.total}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Clock size={14} color="#38bdf8" /> Response Time
          </div>
          <div className="stat-card-value">{data.productivity_metrics.average_response_time_hrs}h</div>
          <div className="stat-card-footer">
            Read rate: <span className="trend-up" style={{ color: 'var(--info)' }}>{data.productivity_metrics.read_rate}%</span>
          </div>
        </div>
      </div>

      <div className="charts-grid">
        {/* Email Volume Trend Line Chart */}
        <div className="chart-card">
          <h2 className="chart-title">Inbox Traffic (Last 7 Days)</h2>
          <div style={{ width: '100%', height: '100%', minHeight: '250px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.volume_timeline} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                <XAxis dataKey="day" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', borderRadius: '8px' }}
                  labelStyle={{ color: 'var(--text-primary)', fontWeight: 600 }}
                />
                <Line type="monotone" dataKey="emails" stroke="var(--primary)" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category breakdown Pie Chart */}
        <div className="chart-card">
          <h2 className="chart-title">Category Distribution</h2>
          <div style={{ width: '100%', height: '100%', minHeight: '230px', display: 'flex', justifyContent: 'center', alignItems: 'center', position: 'relative' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.category_distribution}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {data.category_distribution.map((entry: any, index: number) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', borderRadius: '8px' }}
                />
              </PieChart>
            </ResponsiveContainer>
            
            {/* Custom Legend */}
            <div style={{ position: 'absolute', bottom: '10px', display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center' }}>
              {data.category_distribution.map((entry: any, index: number) => (
                <div key={index} style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: entry.color }}></div>
                  <span style={{ color: 'var(--text-secondary)' }}>{entry.name} ({entry.value})</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
