import type { Snapshot } from '@/lib/snapshot'

const types = { menu: '菜单', book: '书单', project: '项目成果', announcement: '公告与活动' }
export function VenueDisplay({ data, preview = false }: { data: Snapshot; preview?: boolean }) {
  const imageUrl = (id: number) => '/media/' + encodeURIComponent(data.location.slug) + '/' + id
  return <>
    <header className="venue-heading">
      <h1>{data.location.name}</h1>
      {data.location.summary && <p>{data.location.summary}</p>}
      {(data.location.hours || data.location.address) && <p className="muted">{[data.location.hours, data.location.address].filter(Boolean).join(' · ')}</p>}
    </header>
    {Object.entries(types).map(([kind, label]) => {
      const items = data.items.filter((item) => item.kind === kind)
      if (!items.length) return null
      return <section key={kind} className="display-section">
        <h2>{label}</h2>
        <ul className="display-grid">{items.map((item) => <li key={item.id}>
          {!preview && item.image && <img src={imageUrl(item.image.id)} alt={item.image.alt} loading="lazy" />}
          {item.category && <small className="muted">{item.category}</small>}
          <h3>{item.title}</h3>
          {item.summary && <p>{item.summary}</p>}
          <div className="price">
            {item.price !== undefined && <span>{new Intl.NumberFormat('zh-CN', { style: 'currency', currency: item.currency }).format(item.price)}</span>}
            {item.soldOut && <small>已售罄</small>}
          </div>
        </li>)}</ul>
      </section>
    })}
    {data.people.length > 0 && <section className="display-section">
      <h2>我们的团队</h2>
      <ul className="display-grid">{data.people.map((person) => <li key={person.id}>
        {!preview && person.image && <img src={imageUrl(person.image.id)} alt={person.image.alt} loading="lazy" />}
        <h3>{person.name}</h3><small>{person.title}</small>{person.bio && <p>{person.bio}</p>}
      </li>)}</ul>
    </section>}
  </>
}
