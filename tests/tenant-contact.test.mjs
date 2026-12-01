import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {create,act} from 'react-test-renderer';
import {loadComponent} from './component-loader.mjs';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const ui=loadComponent('components/platform/console-ui.tsx');
const hooks=loadComponent('lib/use-unsaved-changes.ts');
const rules=loadComponent('lib/console-rules.ts');
const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2r0AAAAASUVORK5CYII=';
test('contact details and sign-in notice save trimmed, only when changed',async t=>{
 const oldWindow=globalThis.window,oldReader=globalThis.FileReader;
 globalThis.window={addEventListener(){},removeEventListener(){}};
 globalThis.FileReader=class {readAsDataURL(){this.result=logo;this.onload()}};
 const writes=[];
 let settings={displayName:'Trường thử nghiệm',primaryColor:'#2563eb',timezone:'Asia/Ho_Chi_Minh',revision:3,address:'Cũ',phone:'',loginNotice:''};
 const api={tenant:async()=>({tenant:{name:'Trường thử nghiệm',slug:'school',status:'ACTIVE'},domains:[]}),tenantProfile:async()=>({name:'Trường thử nghiệm',slug:'school',baseDomain:'example.test',revision:1}),settings:async()=>({...settings}),subscription:async()=>({planId:'plan',status:'ACTIVE',periodStart:'2026-01-01',periodEnd:'2030-01-01T00:00:00Z',revision:1}),usage:async()=>[],quota:async()=>({additional:{ai_tokens:0,email_messages:0,storage_bytes:0},limits:{},revision:0}),updateTenant:async(id,input)=>{writes.push({id,input});settings={...settings,...input.settings,revision:settings.revision+1}}};
 const {TenantPanel}=loadComponent('components/platform/tenant-panel.tsx',{
  'next/image':{default:p=>React.createElement('img',p)},
  '@/lib/platform-api':{platformApi:api},'./tenant-admin-password-panel':{TenantAdminPasswordPanel:()=>null},
  './tenant-usage-panel':{TenantUsagePanel:()=>null},
  './domain-provision-panel':{DomainProvisionPanel:()=>null},'@/lib/tenant-domains':{previewTenantDomains:()=>[]},'@/lib/tenant-portal':{tenantPortalUrl:()=>''},'@/lib/use-unsaved-changes':hooks,'@/lib/console-rules':rules,'@/lib/tenant-quota':loadComponent('lib/tenant-quota.ts'),
  './console-ui':{...ui,Modal:({children,footer,close})=>React.createElement('test-modal',null,children,typeof footer==='function'?footer(close):footer),DiscardChangesDialog:()=>null},
 });
 let renderer;await act(async()=>{renderer=create(React.createElement(TenantPanel,{id:'school-id',plans:[{id:'plan',active:true,limits:{}}],close(){},updated(){}}));await new Promise(setImmediate);});
 t.after(async()=>{await act(async()=>renderer.unmount());globalThis.window=oldWindow;globalThis.FileReader=oldReader});
 const field=label=>renderer.root.findAll(node=>node.type==='input'||node.type==='textarea').find(node=>node.props.value!==undefined&&node.props.placeholder?.startsWith(label));
 assert.equal(field('VD: 12').props.value,'Cũ');
 await act(async()=>field('VD: 0256').props.onChange({target:{value:'0256 3822 123'}}));
 await act(async()=>field('VD: Học').props.onChange({target:{value:'  Nghỉ lễ 2/9  '}}));
 await act(async()=>{await renderer.root.findByType('form').props.onSubmit({preventDefault(){}});await new Promise(setImmediate)});
 assert.deepEqual(writes,[{id:'school-id',input:{settings:{displayName:'Trường thử nghiệm',primaryColor:'#2563eb',expectedRevision:3,phone:'0256 3822 123',loginNotice:'Nghỉ lễ 2/9'}}}]);
});
