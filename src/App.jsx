import { useState, useEffect } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  PieChart, Pie, Cell, LineChart, Line, ResponsiveContainer
} from "recharts";

const API = "http://localhost:8000";
const COLORS = ["#6366f1","#22d3ee","#f59e0b","#10b981","#f43f5e","#a78bfa","#34d399","#fb923c"];

function fmt(val) {
  if (val >= 10000000) return `₹${(val/10000000).toFixed(2)}Cr`;
  if (val >= 100000)   return `₹${(val/100000).toFixed(2)}L`;
  if (val >= 1000)     return `₹${(val/1000).toFixed(1)}K`;
  return `₹${val}`;
}

function StatCard({ title, value, sub, color }) {
  return (
    <div style={{
      background: "#1e1e2e", border: `1px solid ${color}40`,
      borderRadius: 12, padding: "20px 24px", minWidth: 180, flex: 1
    }}>
      <div style={{ color: "#888", fontSize: 13, marginBottom: 6 }}>{title}</div>
      <div style={{ color, fontSize: 26, fontWeight: 700 }}>{value}</div>
      {sub && <div style={{ color: "#666", fontSize: 12, marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

export default function App() {
  const [tab, setTab]         = useState("overview");
  const [summary, setSummary] = useState(null);
  const [pareto, setPareto]   = useState(null);
  const [inventory, setInventory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState("");
  const [classifyInput, setClassifyInput] = useState({ part_name: "", brand: "", part_code: "" });
  const [classifyResult, setClassifyResult] = useState(null);
  const [classifying, setClassifying] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch(`${API}/summary`).then(r => r.json()),
      fetch(`${API}/pareto`).then(r => r.json()),
      fetch(`${API}/inventory`).then(r => r.json()),
    ]).then(([s, p, inv]) => {
      setSummary(s);
      setPareto(p);
      setInventory(inv);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  async function handleClassify() {
    if (!classifyInput.part_name.trim()) return;
    setClassifying(true);
    setClassifyResult(null);
    try {
      const res = await fetch(`${API}/classify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(classifyInput),
      });
      const data = await res.json();
      setClassifyResult(data);
    } catch(e) {
      setClassifyResult({ error: "Failed to classify" });
    }
    setClassifying(false);
  }

  const tabs = ["overview","pareto","categories","brands","classify","inventory"];

  if (loading) return (
    <div style={{ background:"#0f0f1a", minHeight:"100vh", display:"flex",
      alignItems:"center", justifyContent:"center", color:"#6366f1", fontSize:20 }}>
      Loading Ekam Inventory...
    </div>
  );

  const filteredItems = inventory?.items?.filter(i =>
    !search || i.part_name?.toLowerCase().includes(search.toLowerCase()) ||
    i.part_code?.toLowerCase().includes(search.toLowerCase()) ||
    i.brand?.toLowerCase().includes(search.toLowerCase())
  ) || [];

  return (
    <div style={{ background:"#0f0f1a", minHeight:"100vh", color:"#e2e8f0", fontFamily:"sans-serif" }}>
      {/* Header */}
      <div style={{ background:"#1e1e2e", borderBottom:"1px solid #2d2d44", padding:"16px 32px",
        display:"flex", alignItems:"center", gap:16 }}>
        <div style={{ width:36, height:36, background:"#6366f1", borderRadius:8,
          display:"flex", alignItems:"center", justifyContent:"center", fontWeight:700, fontSize:18 }}>E</div>
        <div>
          <div style={{ fontWeight:700, fontSize:18 }}>Ekam Automation</div>
          <div style={{ color:"#888", fontSize:12 }}>AI Inventory Intelligence</div>
        </div>
        <div style={{ marginLeft:"auto", background:"#12b76a20", color:"#12b76a",
          padding:"4px 12px", borderRadius:20, fontSize:12, border:"1px solid #12b76a40" }}>
          ● Live — {summary?.total_items} items
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display:"flex", gap:4, padding:"12px 32px", background:"#1e1e2e",
        borderBottom:"1px solid #2d2d44" }}>
        {tabs.map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            padding:"8px 18px", borderRadius:8, border:"none", cursor:"pointer", fontSize:13,
            background: tab===t ? "#6366f1" : "transparent",
            color: tab===t ? "#fff" : "#888",
            textTransform:"capitalize"
          }}>{t}</button>
        ))}
      </div>

      <div style={{ padding:"24px 32px" }}>

        {/* OVERVIEW */}
        {tab === "overview" && summary && (
          <div>
            <div style={{ display:"flex", gap:16, marginBottom:24, flexWrap:"wrap" }}>
              <StatCard title="Total Items"      value={summary.total_items}           color="#6366f1" />
              <StatCard title="Total Stock Value" value={fmt(summary.total_value)}     color="#22d3ee" />
              <StatCard title="Avg Unit Price"   value={fmt(summary.avg_price)}        color="#f59e0b" />
              <StatCard title="Categories"       value={summary.total_categories}      color="#10b981" />
              <StatCard title="Brands"           value={summary.total_brands}          color="#f43f5e" />
            </div>

            {/* Price Distribution */}
            <div style={{ background:"#1e1e2e", borderRadius:12, padding:20, marginBottom:20 }}>
              <div style={{ fontWeight:600, marginBottom:16 }}>Price Distribution</div>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={Object.entries(summary.price_dist).map(([k,v]) => ({ range:k, count:v }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2d2d44" />
                  <XAxis dataKey="range" stroke="#888" />
                  <YAxis stroke="#888" />
                  <Tooltip contentStyle={{ background:"#1e1e2e", border:"1px solid #2d2d44" }} />
                  <Bar dataKey="count" fill="#6366f1" radius={[4,4,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Top 10 categories by value */}
            <div style={{ background:"#1e1e2e", borderRadius:12, padding:20 }}>
              <div style={{ fontWeight:600, marginBottom:16 }}>Top 10 Categories by Stock Value</div>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart layout="vertical"
                  data={summary.category_stats.slice(0,10).map(c => ({
                    name: c.category?.length > 20 ? c.category.slice(0,20)+"…" : c.category,
                    value: Math.round(c.total_value/100000)
                  }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2d2d44" />
                  <XAxis type="number" stroke="#888" tickFormatter={v => `₹${v}L`} />
                  <YAxis type="category" dataKey="name" stroke="#888" width={160} tick={{ fontSize:11 }} />
                  <Tooltip contentStyle={{ background:"#1e1e2e", border:"1px solid #2d2d44" }}
                    formatter={v => [`₹${v}L`]} />
                  <Bar dataKey="value" fill="#22d3ee" radius={[0,4,4,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* PARETO */}
        {tab === "pareto" && pareto && (
          <div>
            <div style={{ display:"flex", gap:16, marginBottom:24, flexWrap:"wrap" }}>
              {pareto.class_summary.map((c,i) => (
                <StatCard key={c.pareto_class}
                  title={`Class ${c.pareto_class}`}
                  value={c.item_count + " items"}
                  sub={fmt(c.total_value)}
                  color={["#10b981","#f59e0b","#f43f5e"][i]} />
              ))}
            </div>
            <div style={{ background:"#1e1e2e", borderRadius:12, padding:20, marginBottom:20 }}>
              <div style={{ fontWeight:600, marginBottom:16 }}>Pareto Distribution</div>
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={pareto.class_summary} dataKey="item_count" nameKey="pareto_class"
                    cx="50%" cy="50%" outerRadius={100} label={({pareto_class,item_count}) => `${pareto_class}: ${item_count}`}>
                    {pareto.class_summary.map((_,i) => (
                      <Cell key={i} fill={["#10b981","#f59e0b","#f43f5e"][i]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ background:"#1e1e2e", border:"1px solid #2d2d44" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div style={{ background:"#1e1e2e", borderRadius:12, padding:20 }}>
              <div style={{ fontWeight:600, marginBottom:12 }}>Top 50 Items by Value</div>
              <div style={{ overflowX:"auto" }}>
                <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
                  <thead>
                    <tr style={{ borderBottom:"1px solid #2d2d44" }}>
                      {["#","Part Name","Category","Brand","Price","Qty","Total Value","Class"].map(h => (
                        <th key={h} style={{ padding:"8px 10px", textAlign:"left", color:"#888" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pareto.top_50_items.map((item,i) => (
                      <tr key={i} style={{ borderBottom:"1px solid #1a1a2e" }}>
                        <td style={{ padding:"7px 10px", color:"#666" }}>{i+1}</td>
                        <td style={{ padding:"7px 10px", maxWidth:260, overflow:"hidden",
                          textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.part_name}</td>
                        <td style={{ padding:"7px 10px", color:"#888" }}>{item.category}</td>
                        <td style={{ padding:"7px 10px", color:"#888" }}>{item.brand || "—"}</td>
                        <td style={{ padding:"7px 10px", color:"#f59e0b" }}>{fmt(item.price)}</td>
                        <td style={{ padding:"7px 10px" }}>{item.quantity}</td>
                        <td style={{ padding:"7px 10px", color:"#22d3ee", fontWeight:600 }}>{fmt(item.total_value)}</td>
                        <td style={{ padding:"7px 10px" }}>
                          <span style={{ background: item.pareto_class==="A"?"#10b98120":item.pareto_class==="B"?"#f59e0b20":"#f43f5e20",
                            color: item.pareto_class==="A"?"#10b981":item.pareto_class==="B"?"#f59e0b":"#f43f5e",
                            padding:"2px 8px", borderRadius:4, fontSize:11 }}>{item.pareto_class}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* CATEGORIES */}
        {tab === "categories" && summary && (
          <div>
            <div style={{ background:"#1e1e2e", borderRadius:12, padding:20, marginBottom:20 }}>
              <div style={{ fontWeight:600, marginBottom:16 }}>All Categories — Stock Value</div>
              <ResponsiveContainer width="100%" height={420}>
                <BarChart layout="vertical"
                  data={summary.category_stats.slice(0,20).map(c => ({
                    name: c.category?.length > 24 ? c.category.slice(0,24)+"…" : c.category,
                    value: Math.round(c.total_value/100000),
                    count: c.item_count
                  }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2d2d44" />
                  <XAxis type="number" stroke="#888" tickFormatter={v=>`₹${v}L`} />
                  <YAxis type="category" dataKey="name" stroke="#888" width={180} tick={{ fontSize:10 }} />
                  <Tooltip contentStyle={{ background:"#1e1e2e", border:"1px solid #2d2d44" }}
                    formatter={(v,n) => n==="value"?[`₹${v}L`,"Stock Value"]:[v,"Items"]} />
                  <Bar dataKey="value" fill="#6366f1" radius={[0,4,4,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div style={{ background:"#1e1e2e", borderRadius:12, padding:20 }}>
              <div style={{ fontWeight:600, marginBottom:12 }}>Category Details</div>
              <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
                <thead>
                  <tr style={{ borderBottom:"1px solid #2d2d44" }}>
                    {["Category","Items","Total Value","Avg Price","Total Qty"].map(h => (
                      <th key={h} style={{ padding:"8px 10px", textAlign:"left", color:"#888" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {summary.category_stats.map((c,i) => (
                    <tr key={i} style={{ borderBottom:"1px solid #1a1a2e" }}>
                      <td style={{ padding:"7px 10px", textTransform:"capitalize" }}>{c.category}</td>
                      <td style={{ padding:"7px 10px" }}>{c.item_count}</td>
                      <td style={{ padding:"7px 10px", color:"#22d3ee" }}>{fmt(c.total_value)}</td>
                      <td style={{ padding:"7px 10px", color:"#f59e0b" }}>{fmt(c.avg_price)}</td>
                      <td style={{ padding:"7px 10px" }}>{c.total_qty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* BRANDS */}
        {tab === "brands" && summary && (
          <div>
            <div style={{ display:"flex", gap:16, marginBottom:24, flexWrap:"wrap" }}>
              {summary.brand_stats.slice(0,4).map((b,i) => (
                <StatCard key={b.brand} title={b.brand || "Unknown"}
                  value={fmt(b.total_value)} sub={`${b.item_count} items`}
                  color={COLORS[i]} />
              ))}
            </div>
            <div style={{ display:"flex", gap:16, marginBottom:20 }}>
              <div style={{ flex:1, background:"#1e1e2e", borderRadius:12, padding:20 }}>
                <div style={{ fontWeight:600, marginBottom:16 }}>Brand — Stock Value</div>
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie data={summary.brand_stats.filter(b=>b.brand).map(b=>({
                      name:b.brand, value:Math.round(b.total_value/100000)
                    }))} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100}
                      label={({name,percent})=>`${name} ${(percent*100).toFixed(0)}%`}>
                      {summary.brand_stats.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
                    </Pie>
                    <Tooltip contentStyle={{ background:"#1e1e2e", border:"1px solid #2d2d44" }}
                      formatter={v=>[`₹${v}L`]} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ flex:1, background:"#1e1e2e", borderRadius:12, padding:20 }}>
                <div style={{ fontWeight:600, marginBottom:16 }}>Brand — Item Count</div>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={summary.brand_stats.filter(b=>b.brand).map(b=>({
                    name:b.brand, count:b.item_count
                  }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2d2d44" />
                    <XAxis dataKey="name" stroke="#888" tick={{ fontSize:11 }} />
                    <YAxis stroke="#888" />
                    <Tooltip contentStyle={{ background:"#1e1e2e", border:"1px solid #2d2d44" }} />
                    <Bar dataKey="count" radius={[4,4,0,0]}>
                      {summary.brand_stats.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* CLASSIFY */}
        {tab === "classify" && (
          <div style={{ maxWidth:600 }}>
            <div style={{ background:"#1e1e2e", borderRadius:12, padding:24, marginBottom:20 }}>
              <div style={{ fontWeight:600, fontSize:16, marginBottom:16 }}>🤖 AI Part Classifier</div>
              <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                {[
                  { key:"part_name", label:"Part Name *", placeholder:"e.g. Digital Output Module 24V DC 16 points" },
                  { key:"brand",     label:"Brand",       placeholder:"e.g. SIEMENS" },
                  { key:"part_code", label:"Part Code",   placeholder:"e.g. 6ES7288-2DT16" },
                ].map(f => (
                  <div key={f.key}>
                    <label style={{ color:"#888", fontSize:12, display:"block", marginBottom:4 }}>{f.label}</label>
                    <input value={classifyInput[f.key]}
                      onChange={e => setClassifyInput(p => ({...p, [f.key]: e.target.value}))}
                      placeholder={f.placeholder}
                      style={{ width:"100%", background:"#0f0f1a", border:"1px solid #2d2d44",
                        borderRadius:8, padding:"10px 14px", color:"#e2e8f0", fontSize:14,
                        outline:"none", boxSizing:"border-box" }} />
                  </div>
                ))}
                <button onClick={handleClassify} disabled={classifying}
                  style={{ background:"#6366f1", color:"#fff", border:"none", borderRadius:8,
                    padding:"12px", fontSize:14, cursor:"pointer", fontWeight:600, marginTop:4 }}>
                  {classifying ? "Classifying..." : "Classify Part"}
                </button>
              </div>
            </div>

            {classifyResult && !classifyResult.error && (
              <div style={{ background:"#1e1e2e", borderRadius:12, padding:24 }}>
                <div style={{ fontWeight:600, marginBottom:16 }}>Classification Result</div>
                <div style={{ display:"flex", gap:12, flexWrap:"wrap", marginBottom:16 }}>
                  <div style={{ background:"#6366f120", border:"1px solid #6366f140",
                    borderRadius:8, padding:"12px 16px", flex:1 }}>
                    <div style={{ color:"#888", fontSize:11 }}>Category</div>
                    <div style={{ color:"#6366f1", fontWeight:600, fontSize:16, textTransform:"capitalize" }}>
                      {classifyResult.category}
                    </div>
                  </div>
                  <div style={{ background:"#10b98120", border:"1px solid #10b98140",
                    borderRadius:8, padding:"12px 16px", flex:1 }}>
                    <div style={{ color:"#888", fontSize:11 }}>Confidence</div>
                    <div style={{ color:"#10b981", fontWeight:600, fontSize:16 }}>
                      {(classifyResult.confidence * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div style={{ background:"#f59e0b20", border:"1px solid #f59e0b40",
                    borderRadius:8, padding:"12px 16px", flex:1 }}>
                    <div style={{ color:"#888", fontSize:11 }}>Method</div>
                    <div style={{ color:"#f59e0b", fontWeight:600, fontSize:13 }}>
                      {classifyResult.method}
                    </div>
                  </div>
                </div>
                {classifyResult.similar_items?.length > 0 && (
                  <>
                    <div style={{ color:"#888", fontSize:13, marginBottom:8 }}>Similar items in inventory:</div>
                    {classifyResult.similar_items.map((item,i) => (
                      <div key={i} style={{ background:"#0f0f1a", borderRadius:8, padding:"10px 14px",
                        marginBottom:8, fontSize:12, display:"flex", justifyContent:"space-between" }}>
                        <span style={{ color:"#e2e8f0" }}>{item.part_name}</span>
                        <span style={{ color:"#888" }}>{fmt(item.price)}</span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
            {classifyResult?.error && (
              <div style={{ background:"#f43f5e20", border:"1px solid #f43f5e40",
                borderRadius:12, padding:16, color:"#f43f5e" }}>{classifyResult.error}</div>
            )}
          </div>
        )}

        {/* INVENTORY */}
        {tab === "inventory" && inventory && (
          <div>
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, part code or brand..."
              style={{ width:"100%", background:"#1e1e2e", border:"1px solid #2d2d44",
                borderRadius:8, padding:"12px 16px", color:"#e2e8f0", fontSize:14,
                outline:"none", marginBottom:16, boxSizing:"border-box" }} />
            <div style={{ color:"#888", fontSize:13, marginBottom:12 }}>
              Showing {Math.min(filteredItems.length, 100)} of {filteredItems.length} items
            </div>
            <div style={{ background:"#1e1e2e", borderRadius:12, padding:20, overflowX:"auto" }}>
              <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
                <thead>
                  <tr style={{ borderBottom:"1px solid #2d2d44" }}>
                    {["Part Name","Predicted Cat","Brand","Part Code","Price","Qty","Total Value","Confidence","Class"].map(h => (
                      <th key={h} style={{ padding:"8px 10px", textAlign:"left", color:"#888", whiteSpace:"nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.slice(0,100).map((item,i) => (
                    <tr key={i} style={{ borderBottom:"1px solid #1a1a2e" }}>
                      <td style={{ padding:"7px 10px", maxWidth:220, overflow:"hidden",
                        textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.part_name}</td>
                      <td style={{ padding:"7px 10px", color:"#6366f1", textTransform:"capitalize",
                        whiteSpace:"nowrap" }}>{item.predicted_category}</td>
                      <td style={{ padding:"7px 10px", color:"#888" }}>{item.brand || "—"}</td>
                      <td style={{ padding:"7px 10px", color:"#888", fontFamily:"monospace" }}>{item.part_code}</td>
                      <td style={{ padding:"7px 10px", color:"#f59e0b", whiteSpace:"nowrap" }}>{fmt(item.price)}</td>
                      <td style={{ padding:"7px 10px" }}>{item.quantity}</td>
                      <td style={{ padding:"7px 10px", color:"#22d3ee", whiteSpace:"nowrap" }}>{fmt(item.total_value)}</td>
                      <td style={{ padding:"7px 10px" }}>
                        <div style={{ background:"#2d2d44", borderRadius:4, height:6, width:60 }}>
                          <div style={{ background: item.confidence>0.5?"#10b981":item.confidence>0.3?"#f59e0b":"#f43f5e",
                            width:`${item.confidence*100}%`, height:"100%", borderRadius:4 }} />
                        </div>
                        <span style={{ color:"#888", fontSize:10 }}>{(item.confidence*100).toFixed(0)}%</span>
                      </td>
                      <td style={{ padding:"7px 10px" }}>
                        <span style={{ background: item.pareto_class==="A"?"#10b98120":item.pareto_class==="B"?"#f59e0b20":"#f43f5e20",
                          color: item.pareto_class==="A"?"#10b981":item.pareto_class==="B"?"#f59e0b":"#f43f5e",
                          padding:"2px 8px", borderRadius:4, fontSize:11 }}>{item.pareto_class}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}