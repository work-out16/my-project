import { useState } from 'react';
import { Icon } from '../components/Icons';
import { Button } from '../components/ui';
import { useConfig } from '../context/Config';
import { money } from '../lib/format';
import { useTitle } from '../lib/hooks';
import { Link, useNavigate } from '../lib/router';

export function About() {
  useTitle('About us');
  const { config } = useConfig();
  const navigate = useNavigate();
  return (
    <div className="container page narrow-wide">
      <h1 className="page-title">About {config.store.name}</h1>
      <div className="prose">
        <p><strong>{config.store.name}</strong> is a technology company that brings dependable devices and everyday essentials to customers through a simple, secure online shop.</p>
        <p>We focus on three things: honest product information, fair prices, and delivery you can count on. Every order is tracked from approval to your door, and you can pay online or when your order arrives.</p>
      </div>
      <div className="value-grid">
        {[['shield', 'Trusted checkout', 'Payments are verified on the server before an order is confirmed.'],
          ['truck', 'Reliable delivery', 'Most orders arrive within 2-4 days, with live status updates.'],
          ['refresh', 'Easy returns', 'Not happy? Unused items can be returned within 7 days.'],
          ['headphones', 'Real support', 'Talk to a person who can actually fix your problem.']].map(([icon, title, text]) => (
          <div key={title} className="value-card"><span className="perk-icon"><Icon name={icon} size={22} /></span><h3>{title}</h3><p>{text}</p></div>
        ))}
      </div>
      <p className="center"><Button size="lg" onClick={() => navigate('/shop')}>Start shopping</Button></p>
    </div>
  );
}

const FAQ = (config) => [
  ['How long does delivery take?', `Most orders are delivered within 2-4 days. Delivery costs ${money(config.shipping_fee)}, and is free for orders over ${money(config.free_shipping_threshold)}.`],
  ['Which payment methods can I use?', 'You can pay online with Chapa (Telebirr, CBE Birr, M-Pesa and cards), pay in cash when your order is delivered, or send a bank transfer.'],
  ['Can I cancel my order?', 'Yes. Pending orders that are not yet paid can be cancelled from the order page. After that, please contact us and quote your order number.'],
  ['What is your return policy?', 'Unused items in their original packaging can be returned within 7 days of delivery. Contact support to arrange a pickup or refund.'],
  ['How do I track my order?', 'Open “My orders” after signing in. Each order shows a live progress timeline from approval to delivery.'],
];

export function Contact() {
  useTitle('Contact & FAQ');
  const { config } = useConfig();
  const [open, setOpen] = useState(0);
  const items = FAQ(config);
  return (
    <div className="container page narrow-wide">
      <h1 className="page-title">Contact us</h1>
      <div className="contact-cards">
        {config.store.phone && <a className="value-card" href={`tel:${config.store.phone.replace(/\s/g, '')}`}><span className="perk-icon"><Icon name="phone" size={22} /></span><h3>Call us</h3><p>{config.store.phone}</p></a>}
        {config.store.email && <a className="value-card" href={`mailto:${config.store.email}`}><span className="perk-icon"><Icon name="mail" size={22} /></span><h3>Email</h3><p>{config.store.email}</p></a>}
        {config.store.address && <div className="value-card"><span className="perk-icon"><Icon name="pin" size={22} /></span><h3>Visit</h3><p>{config.store.address}</p></div>}
      </div>
      <h2 className="faq-title">Delivery, returns & FAQ</h2>
      <div className="faq">
        {items.map(([q, a], i) => (
          <div key={q} className={`faq-item${open === i ? ' open' : ''}`}>
            <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{q}<Icon name="down" size={18} /></button>
            {open === i && <p>{a}</p>}
          </div>
        ))}
      </div>
      <p className="muted center">Still need help? Email us and include your order number. Order status is always available in <Link to="/account/orders">My orders</Link>.</p>
    </div>
  );
}

export function NotFound({ title = 'Page not found', text = "The page you're looking for doesn't exist or has moved." }) {
  const navigate = useNavigate();
  useTitle(title);
  return (
    <div className="container page">
      <div className="empty-state">
        <span className="empty-icon"><Icon name="search" size={30} /></span>
        <h1 className="h2">{title}</h1>
        <p>{text}</p>
        <Button onClick={() => navigate('/')}>Back to home</Button>
      </div>
    </div>
  );
}
