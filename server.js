import express from 'express';
import Database from 'better-sqlite3';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
const db = new Database(process.env.DB_PATH || path.join(__dirname, 'followupos.db'));
db.pragma('journal_mode = WAL');
db.exec(`CREATE TABLE IF NOT EXISTS leads (
 id INTEGER PRIMARY KEY AUTOINCREMENT, company TEXT NOT NULL, contact TEXT NOT NULL,
 email TEXT DEFAULT '', deal_value REAL DEFAULT 0, stage TEXT DEFAULT 'New',
 notes TEXT DEFAULT '', next_followup TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
db.exec(`CREATE TABLE IF NOT EXISTS followups (
 id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER NOT NULL, title TEXT NOT NULL,
 due_date TEXT NOT NULL, status TEXT DEFAULT 'Pending', notes TEXT DEFAULT '',
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(lead_id) REFERENCES leads(id)
)`);
const count = db.prepare('SELECT COUNT(*) n FROM leads').get().n;
if (!count) {
 const add = db.prepare('INSERT INTO leads(company,contact,email,deal_value,stage,notes,next_followup) VALUES(?,?,?,?,?,?,?)');
 const ids = [
  add.run('Acme Technologies','Rohan Mehta','rohan@acme.example',200000,'Proposal','Interested in annual plan; proposal requested.','2027-01-03').lastInsertRowid,
  add.run('Northstar Labs','Priya Shah','priya@northstar.example',85000,'Qualified','Needs a product walkthrough for the operations team.','2027-01-02').lastInsertRowid,
  add.run('Bloom Retail','Ananya Rao','ananya@bloom.example',125000,'Negotiation','Discussing onboarding and pricing.','2027-01-05').lastInsertRowid,
  add.run('Vertex Consulting','Kabir Jain','kabir@vertex.example',45000,'New','Intro call completed; explore fit.','2027-01-01').lastInsertRowid
 ];
 const task = db.prepare('INSERT INTO followups(lead_id,title,due_date,notes) VALUES(?,?,?,?)');
 task.run(ids[0],'Send annual plan proposal','2027-01-03','Share pricing and scope');
 task.run(ids[1],'Book product walkthrough','2027-01-02','Invite operations stakeholders');
 task.run(ids[2],'Follow up on pricing','2027-01-05','Confirm decision timeline');
 task.run(ids[3],'Intro follow-up','2027-01-01','Send overview deck');
}
const leadSelect = `SELECT l.*, (SELECT COUNT(*) FROM followups f WHERE f.lead_id=l.id AND f.status='Pending') pending_count FROM leads l`;
app.get('/api/leads', (_req,res)=>res.json(db.prepare(`${leadSelect} ORDER BY l.updated_at DESC`).all()));
app.get('/api/followups', (_req,res)=>res.json(db.prepare(`SELECT f.*, l.company, l.contact FROM followups f JOIN leads l ON l.id=f.lead_id ORDER BY f.due_date ASC`).all()));
app.post('/api/leads', (req,res)=>{
 const {company,contact,email='',deal_value=0,stage='New',notes='',next_followup=''}=req.body||{};
 if(!company?.trim()||!contact?.trim()) return res.status(400).json({error:'Company and contact are required.'});
 const r=db.prepare('INSERT INTO leads(company,contact,email,deal_value,stage,notes,next_followup) VALUES(?,?,?,?,?,?,?)').run(company.trim(),contact.trim(),email,Number(deal_value)||0,stage,notes,next_followup);
 res.status(201).json(db.prepare(`${leadSelect} WHERE l.id=?`).get(r.lastInsertRowid));
});
app.patch('/api/leads/:id',(req,res)=>{
 const fields=['company','contact','email','deal_value','stage','notes','next_followup'];
 const updates=fields.filter(k=>req.body?.[k]!==undefined);
 if(!updates.length) return res.status(400).json({error:'No editable fields supplied.'});
 const sql=updates.map(k=>`${k}=?`).join(', ');
 db.prepare(`UPDATE leads SET ${sql}, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...updates.map(k=>req.body[k]),req.params.id);
 const lead=db.prepare(`${leadSelect} WHERE l.id=?`).get(req.params.id);
 if(!lead) return res.status(404).json({error:'Lead not found.'}); res.json(lead);
});
app.post('/api/followups',(req,res)=>{
 const {lead_id,title,due_date,notes=''}=req.body||{};
 if(!lead_id||!title?.trim()||!due_date) return res.status(400).json({error:'Lead, title and due date are required.'});
 if(!db.prepare('SELECT id FROM leads WHERE id=?').get(lead_id)) return res.status(404).json({error:'Lead not found.'});
 const r=db.prepare('INSERT INTO followups(lead_id,title,due_date,notes) VALUES(?,?,?,?)').run(lead_id,title.trim(),due_date,notes);
 db.prepare('UPDATE leads SET next_followup=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(due_date,lead_id);
 res.status(201).json(db.prepare('SELECT f.*,l.company,l.contact FROM followups f JOIN leads l ON l.id=f.lead_id WHERE f.id=?').get(r.lastInsertRowid));
});
app.patch('/api/followups/:id',(req,res)=>{
 const {title,due_date,status,notes}=req.body||{}; const fields={title,due_date,status,notes}; const keys=Object.keys(fields).filter(k=>fields[k]!==undefined);
 if(!keys.length) return res.status(400).json({error:'No fields supplied.'});
 db.prepare(`UPDATE followups SET ${keys.map(k=>`${k}=?`).join(', ')} WHERE id=?`).run(...keys.map(k=>fields[k]),req.params.id);
 const item=db.prepare('SELECT f.*,l.company,l.contact FROM followups f JOIN leads l ON l.id=f.lead_id WHERE f.id=?').get(req.params.id);
 if(!item) return res.status(404).json({error:'Follow-up not found.'}); res.json(item);
});

function createMcpServer(){
 const server=new McpServer({name:'FollowUpOS',version:'1.0.0'});
 server.tool('create_lead','Create a sales lead in FollowUpOS. Company and contact are required.',{
  company:z.string().min(1), contact:z.string().min(1), email:z.string().optional(), deal_value:z.number().nonnegative().optional(),
  stage:z.enum(['New','Qualified','Proposal','Negotiation','Won','Lost']).optional(), notes:z.string().optional(), next_followup:z.string().optional()
 },async args=>{
  const r=db.prepare('INSERT INTO leads(company,contact,email,deal_value,stage,notes,next_followup) VALUES(?,?,?,?,?,?,?)').run(args.company,args.contact,args.email||'',args.deal_value||0,args.stage||'New',args.notes||'',args.next_followup||'');
  const lead=db.prepare(`${leadSelect} WHERE l.id=?`).get(r.lastInsertRowid);
  return {content:[{type:'text',text:JSON.stringify(lead)}]};
 });
 server.tool('schedule_followup','Schedule a follow-up task for an existing lead. Date must be YYYY-MM-DD.',{
  lead_id:z.number().int().positive(), title:z.string().min(1), due_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/), notes:z.string().optional()
 },async args=>{
  if(!db.prepare('SELECT id FROM leads WHERE id=?').get(args.lead_id)) return {content:[{type:'text',text:'Error: lead_id does not exist.'}],isError:true};
  const r=db.prepare('INSERT INTO followups(lead_id,title,due_date,notes) VALUES(?,?,?,?)').run(args.lead_id,args.title,args.due_date,args.notes||'');
  db.prepare('UPDATE leads SET next_followup=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(args.due_date,args.lead_id);
  return {content:[{type:'text',text:JSON.stringify(db.prepare('SELECT f.*,l.company,l.contact FROM followups f JOIN leads l ON l.id=f.lead_id WHERE f.id=?').get(r.lastInsertRowid))}]};
 });
 server.tool('list_followups','List leads and follow-up tasks, optionally filtering by task status.',{status:z.enum(['Pending','Completed']).optional()},async ({status})=>{
  const sql=`SELECT f.*,l.company,l.contact,l.deal_value FROM followups f JOIN leads l ON l.id=f.lead_id ${status?'WHERE f.status=?':''} ORDER BY f.due_date`;
  return {content:[{type:'text',text:JSON.stringify(status?db.prepare(sql).all(status):db.prepare(sql).all())}]};
 });
 server.tool('update_lead','Update fields on an existing lead. Supply lead_id and at least one field.',{
  lead_id:z.number().int().positive(), company:z.string().optional(),contact:z.string().optional(),email:z.string().optional(),deal_value:z.number().nonnegative().optional(),
  stage:z.enum(['New','Qualified','Proposal','Negotiation','Won','Lost']).optional(),notes:z.string().optional(),next_followup:z.string().optional()
 },async args=>{
  const {lead_id,...fields}=args; const keys=Object.keys(fields).filter(k=>fields[k]!==undefined);
  if(!keys.length)return {content:[{type:'text',text:'Error: provide a field to update.'}],isError:true};
  db.prepare(`UPDATE leads SET ${keys.map(k=>`${k}=?`).join(', ')},updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...keys.map(k=>fields[k]),lead_id);
  const lead=db.prepare(`${leadSelect} WHERE l.id=?`).get(lead_id); if(!lead)return {content:[{type:'text',text:'Error: lead not found.'}],isError:true};
  return {content:[{type:'text',text:JSON.stringify(lead)}]};
 });
 server.tool('complete_followup','Mark a follow-up task as Completed by its followup_id.',{followup_id:z.number().int().positive()},async ({followup_id})=>{
  const r=db.prepare("UPDATE followups SET status='Completed' WHERE id=?").run(followup_id);
  if(!r.changes)return {content:[{type:'text',text:'Error: follow-up not found.'}],isError:true};
  return {content:[{type:'text',text:JSON.stringify(db.prepare('SELECT * FROM followups WHERE id=?').get(followup_id))}]};
 });
 return server;
}
app.post('/mcp',async(req,res)=>{
 try {const server=createMcpServer(); const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined}); await server.connect(transport); await transport.handleRequest(req,res,req.body);}
 catch(err){console.error('MCP request failed',err); if(!res.headersSent)res.status(500).json({error:'MCP request failed'});}
});
app.get('/mcp',(_req,res)=>res.status(405).json({error:'Use MCP Streamable HTTP POST.'}));
app.delete('/mcp',(_req,res)=>res.status(405).json({error:'Stateless MCP sessions do not support DELETE.'}));
app.get('/health',(_req,res)=>res.json({ok:true,service:'FollowUpOS'}));
const port=process.env.PORT||3000;
app.listen(port,'0.0.0.0',()=>console.log(`FollowUpOS running on http://localhost:${port}`));
