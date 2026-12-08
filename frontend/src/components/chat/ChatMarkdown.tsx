import { Fragment, type ReactNode } from 'react'
import styles from './ChatView.module.css'
// Render text as React nodes. Raw HTML is never interpreted, and code is inert.
function inline(value:string):ReactNode[] {
  return value.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part,i)=>part.startsWith('`')&&part.endsWith('`')?<code key={i}>{part.slice(1,-1)}</code>:part.startsWith('**')&&part.endsWith('**')?<strong key={i}>{part.slice(2,-2)}</strong>:<Fragment key={i}>{part}</Fragment>)
}
const cells=(line:string)=>line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(x=>x.trim())
const separator=(line:string)=>/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)
export function ChatMarkdown({text}:{text:string}) {
  const lines=text.replace(/\r\n/g,'\n').split('\n'), blocks:ReactNode[]=[]
  for(let i=0;i<lines.length;i++){
    const line=lines[i], key=i
    if(!line.trim())continue
    if(line.trim().startsWith('```')){
      const language=line.trim().slice(3), code:string[]=[]
      while(++i<lines.length&&!lines[i].trim().startsWith('```'))code.push(lines[i])
      blocks.push(<div key={key} className={styles.codeBlock}>{language&&<small>{language}</small>}<pre><code>{code.join('\n')}</code></pre></div>);continue
    }
    if(line.includes('|')&&i+1<lines.length&&separator(lines[i+1])){
      const header=cells(line),rows:string[][]=[];i++
      while(i+1<lines.length&&lines[i+1].includes('|')&&lines[i+1].trim())rows.push(cells(lines[++i]))
      blocks.push(<div key={key} className={styles.tableWrap}><table><thead><tr>{header.map((x,j)=><th key={j}>{inline(x)}</th>)}</tr></thead><tbody>{rows.map((row,j)=><tr key={j}>{header.map((_,k)=><td key={k}>{inline(row[k]??'')}</td>)}</tr>)}</tbody></table></div>);continue
    }
    const heading=line.match(/^#{1,6}\s+(.+)$/)
    if(heading){blocks.push(<h3 key={key}>{inline(heading[1])}</h3>);continue}
    if(/^\s*---+\s*$/.test(line)){blocks.push(<hr key={key}/>);continue}
    const list=line.match(/^\s*([-*]|\d+[.)])\s+(.+)$/)
    if(list){const ordered=/^\d/.test(list[1]),items=[list[2]]
      while(i+1<lines.length){const next=lines[i+1].match(/^\s*([-*]|\d+[.)])\s+(.+)$/);if(!next||/^\d/.test(next[1])!==ordered)break;items.push(next[2]);i++}
      const List=ordered?'ol':'ul';blocks.push(<List key={key}>{items.map((x,j)=><li key={j}>{inline(x)}</li>)}</List>);continue}
    if(line.startsWith('> ')){blocks.push(<blockquote key={key}>{inline(line.slice(2))}</blockquote>);continue}
    blocks.push(<p key={key}>{inline(line)}</p>)
  }
  return <div className={styles.markdown}>{blocks}</div>
}
