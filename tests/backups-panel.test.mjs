import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {create,act} from 'react-test-renderer';
import {loadComponent} from './component-loader.mjs';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

const cn=loadComponent('lib/cn.ts');
const tableModules={
  '@/components/ui/data-table':loadComponent('components/ui/data-table.tsx',{'@/lib/cn':cn,'@/components/ui/loading-bar':{LoadingBar:()=>null}}),
  '@/components/ui/table-scroll-area':loadComponent('components/ui/table-scroll-area.tsx',{'@/lib/cn':cn}),
};
async function render(report) {
  const ui=loadComponent('components/platform/console-ui.tsx');
  const panel=loadComponent('components/platform/backups-panel.tsx',{
    ...tableModules,
    '@/lib/platform-api':{platformApi:{backups:async()=>{if(report instanceof Error) throw report;return report}}},
    './console-ui':ui,
  });
  let root;
  await act(async()=>{root=create(React.createElement(panel.BackupsPanel));});
  const text=JSON.stringify(root.toJSON());
  return {text,root,panel};
}
const base={configured:true,bucket:'estude-saas-backup',objectLock:'Enabled',versioning:'Enabled',protected:true,staleAfterHours:26,databaseCount:1,totalBytes:43229213};

test('shows locked backups as healthy and has no destructive actions',async()=>{
  const {text,root}=await render({...base,stale:false,latestDatabase:'2026-12-04T03:39:22Z',backups:[
    {name:'database-20261204T033921Z-c7498445.dump.estbk',versionId:'v1',current:true,kind:'database',size:43229213,createdAt:'2026-12-04T03:39:22Z',mode:'COMPLIANCE',retainUntil:'2027-01-08T03:39:22Z'},
  ]});
  assert.match(text,/Sao lưu đang hoạt động và được khóa/);
  assert.match(text,/Compliance/);
  assert.match(text,/41,2 MB/);
  const buttons=root.root.findAllByType('button');
  assert.equal(buttons.length,1);
  assert.match(JSON.stringify(buttons[0].children.filter((c)=>typeof c==='string')),/Làm mới/);
});

test('warns when the newest locked backup is stale or an entry has no lock',async()=>{
  const {text}=await render({...base,stale:true,latestDatabase:'2026-12-01T19:15:00Z',backups:[
    {name:'database-x.dump.estbk',versionId:'v2',current:true,kind:'database',size:6,createdAt:'2026-12-04T03:39:22Z'},
    {name:'database-x.dump.estbk',versionId:'v1',current:false,kind:'database',size:100,createdAt:'2026-12-01T19:15:00Z',mode:'COMPLIANCE',retainUntil:'2027-01-05T19:15:00Z'},
  ]});
  assert.match(text,/Không có bản sao lưu được khóa trong 26 giờ qua/);
  assert.match(text,/Không có khóa/);
  assert.match(text,/đã bị ghi đè, bản khóa vẫn còn/);
});

test('explains missing configuration and surfaces API errors',async()=>{
  assert.match((await render({configured:false,protected:false,stale:false,staleAfterHours:26,databaseCount:0,totalBytes:0,backups:[]})).text,/Chưa kết nối kho sao lưu/);
  assert.match((await render(new Error('Không đọc được trạng thái sao lưu'))).text,/Không đọc được trạng thái sao lưu/);
});

test('formats byte sizes',()=>{
  const {bytesText}=loadComponent('components/platform/backups-panel.tsx',{...tableModules,'@/lib/platform-api':{platformApi:{}},'./console-ui':{}});
  assert.equal(bytesText(0),'0 B');
  assert.equal(bytesText(1536),'1,5 KB');
});
