import { useEffect, useRef, useState } from 'react'
import { apiUrl } from './config.js'
import {
  ArrowDownToLine, ArrowRight, ArrowUp, BarChart3, Bookmark, Briefcase, Building2, Check,
  ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Code2, Cpu, ExternalLink,
  FileText, History, ListChecks, MapPin, Megaphone, Palette, Paperclip, Pencil, Plus, RefreshCw,
  ScanSearch, Search, Settings, Sparkles, Trash2, TrendingUp, Users, X,
} from 'lucide-react'

const runKey = 'talent-scout-current-run'
const defaultBroadRoles = [
  'Analyst', 'Consultant', 'Designer', 'Developer', 'Engineer',
  'Manager', 'Marketing', 'Operations', 'Sales', 'Specialist',
]
const defaultLocations = [
  'Bangalore, India', 'Bengaluru, India', 'Pune, India', 'Mumbai, India', 'Hyderabad, India',
  'Chennai, India', 'Delhi NCR, India', 'India', 'New York, USA', 'San Francisco, USA',
  'Austin, USA', 'London, UK', 'Toronto, Canada', 'Singapore', 'Berlin, Germany',
]
const roleIcons = {
  Analyst: BarChart3,
  Consultant: Briefcase,
  Designer: Palette,
  Developer: Code2,
  Engineer: Cpu,
  Manager: Users,
  Marketing: Megaphone,
  Operations: Settings,
  Sales: TrendingUp,
  Specialist: Sparkles,
}
const profileFields = [
  ['Role', 'requested_title'],
  ['Main responsibility', 'primary_responsibility'],
  ['Location', 'search_geography'],
  ['Seniority', 'seniority'],
  ['Work setup', 'work_setup'],
  ['Required skills', 'must_have_skills'],
  ['Preferred skills', 'preferred_skills'],
  ['Reporting currency', 'reporting_currency'],
]
const blockingLabels = {
  role: 'the role or main responsibility',
  geography: 'the search location',
  seniority: 'the seniority level',
  work_setup: 'the work setup',
  skills: 'the skills required',
}

async function request(path, data, method) {
  const response = await fetch(apiUrl(path), method || data !== undefined ? {
    method: method || 'POST',
    headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  } : undefined)
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload) {
    const error = new Error(typeof payload?.detail === 'string'
      ? payload.detail : (response.status === 422 ? 'Check the fields and try again.' : 'The app could not reach the server. Check that Uvicorn is running.'))
    error.status = response.status
    throw error
  }
  return payload
}

function CapturedDetails({ profile = {}, plan = null }) {
  const effectiveProfile = {
    ...profile,
    ...(plan?.primary_title ? { requested_title: plan.primary_title } : {}),
    ...(plan?.scope?.geography ? { search_geography: plan.scope.geography } : {}),
  }
  const rows = profileFields.flatMap(([label, key]) => {
    let value = effectiveProfile[key]
    if (key === 'work_setup' && value && effectiveProfile.work_setup_importance) {
      value = `${value} (${effectiveProfile.work_setup_importance})`
    }
    if (Array.isArray(value)) value = value.length ? value.join(', ') : 'None'
    return value ? [[label, value]] : []
  })
  if (plan?.target_postings) {
    rows.push(['Posting target', `${plan.target_postings} high-confidence ads`])
  }
  if (!rows.length) return <p className="profile-empty">Details from your conversation will appear here.</p>
  return (
    <dl className="profile-list">
      {rows.map(([label, value]) => (
        <div className="profile-row" key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  )
}

function SavedRunsList({ runs, activeId, disabled, onSelect, onDelete }) {
  if (!runs.length) return null
  return (
    <ul className="saved-runs-list">
      {runs.map(item => (
        <li key={item.id} className={`saved-run-row ${item.id === activeId ? 'is-active' : ''}`}>
          <button type="button" className="saved-run-item"
            disabled={disabled} onClick={() => onSelect(item.id)}>
            <span className="saved-run-title">{item.title}</span>
            <span className="saved-run-meta">
              {[
                item.geography,
                item.has_brief ? 'Brief ready' : (item.has_analysis ? 'Analyzed' : null),
              ].filter(Boolean).join(' · ') || 'Plan ready'}
            </span>
          </button>
          <button type="button" className="saved-run-delete"
            disabled={disabled}
            aria-label={`Delete saved run ${item.title}`}
            title="Delete saved run"
            onClick={() => onDelete(item.id)}>
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function SavedPlansSection({ plans, open, onToggle, onSelect, disabled }) {
  return (
    <section className="sidebar-profile" aria-label="Search plans">
      <button type="button" className="sidebar-section-toggle" aria-expanded={open} onClick={onToggle}>
        <span className="sidebar-section-title">
          <Bookmark size={17} strokeWidth={1.7} aria-hidden="true" />
          <span>Search plans</span>
        </span>
        <span className="sidebar-section-chevron">
          {plans.length > 0 && <span className="sidebar-count-pill">{plans.length}</span>}
          {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
        </span>
      </button>
      {open && (
        plans.length === 0 ? (
          <p className="profile-empty">Click “Save search plan” on any ready plan to store it here.</p>
        ) : (
          <ul className="saved-runs-list">
            {plans.map(item => (
              <li key={item.id} className="saved-run-row">
                <button type="button" className="saved-run-item" disabled={disabled} onClick={() => onSelect(item)}>
                  <span className="saved-run-title">{item.title}</span>
                  <span className="saved-run-meta">{item.geography}</span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  )
}

function Brand() {
  return <div className="wordmark"><span className="brand-mark"><ScanSearch size={20} strokeWidth={1.65} aria-hidden="true" /></span>Talent Market Scout</div>
}

function Message({ user = false, children, arriving = false, id }) {
  return (
    <article id={id} className={`message ${user ? 'message-user' : 'message-scout'} ${arriving ? 'message-arrive' : ''}`}>
      {!user && <span className="message-avatar" aria-hidden="true"><ScanSearch size={19} strokeWidth={1.7} /></span>}
      <div className="message-body">
        <span className={user ? 'sr-only' : 'message-speaker'}>{user ? 'You' : 'Scout'}</span>
        {children}
      </div>
    </article>
  )
}

function Composer({ value, onChange, onSend, busy, field, hasQuestion }) {
  function submit(event) {
    event.preventDefault()
    if (value.trim() && !busy) onSend(value.trim())
  }

  return (
    <form className="composer" onSubmit={submit}>
      <label className="sr-only" htmlFor="chat-message">Message Scout</label>
      <textarea id="chat-message" ref={field} value={value} onChange={event => onChange(event.target.value)}
        placeholder={hasQuestion ? 'Reply to Scout…' : 'Message Scout…'} maxLength={4000} rows={2}
        aria-describedby={hasQuestion ? 'active-question' : 'composer-hint'} readOnly={busy}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            if (value.trim() && !busy) event.currentTarget.form.requestSubmit()
          }
        }} />
      <div className="composer-tools">
        <span id="composer-hint">Enter to send · Shift + Enter for a new line</span>
        <button type="submit" className="send-button" aria-label="Send message" disabled={busy || !value.trim()}>
          <ArrowUp size={21} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
    </form>
  )
}

function useReveal() {
  const ref = useRef(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element || !window.IntersectionObserver || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setSeen(true)
        observer.disconnect()
      }
    }, { threshold: 0.12 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, seen ? 'scroll-arrive' : '']
}

function RolePickerCard({ broadRoles, roleInput, onChange, onContinue, busy }) {
  const normalized = roleInput.trim().toLowerCase()
  function submit(event) {
    event.preventDefault()
    if (roleInput.trim() && !busy) onContinue(roleInput.trim())
  }
  return (
    <form className="role-picker" onSubmit={submit}>
      <div className="role-search-box">
        <Search size={17} aria-hidden="true" />
        <input
          value={roleInput}
          onChange={event => onChange(event.target.value)}
          placeholder="Search or type a role (e.g., Account Executive, Marketing Manager, Data Analyst)…"
          aria-label="Job role"
          disabled={busy}
        />
      </div>
      <div className="role-grid" role="group" aria-label="Broad role options">
        {broadRoles.map(role => {
          const Icon = roleIcons[role] || Briefcase
          const selected = normalized === role.toLowerCase()
          return (
            <button
              key={role}
              type="button"
              className={`role-tile ${selected ? 'is-selected' : ''}`}
              aria-pressed={selected}
              disabled={busy}
              onClick={() => onChange(role)}
            >
              <span className="role-avatar">
                <Icon size={24} strokeWidth={1.7} aria-hidden="true" />
                {selected && <span className="role-check" aria-hidden="true"><Check size={13} strokeWidth={2.8} /></span>}
              </span>
              <span className="role-label">{role}</span>
            </button>
          )
        })}
      </div>
      <div className="role-picker-actions justify-end">
        <button type="submit" className="button button-primary" disabled={busy || !roleInput.trim()}>
          Next: location <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    </form>
  )
}

function LocationPickerCard({ locations, value, onChange, onSubmit, onBack, busy }) {
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const containerRef = useRef(null)
  const filtered = locations.filter(loc =>
    !value.trim() || loc.toLowerCase().includes(value.trim().toLowerCase())
  )
  const visibleLocations = filtered.length ? filtered : locations

  useEffect(() => {
    function handleOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  function submit(event) {
    event.preventDefault()
    if (value.trim() && !busy) {
      setDropdownOpen(false)
      onSubmit(value.trim())
    }
  }

  return (
    <form className="location-picker" onSubmit={submit} ref={containerRef}>
      <label className="field-label" htmlFor="location-combobox">Search location</label>
      <div className="location-combobox">
        <input
          id="location-combobox"
          value={value}
          disabled={busy}
          autoComplete="off"
          placeholder="Type any city, state, or country — or pick from dropdown"
          onFocus={() => setDropdownOpen(true)}
          onChange={event => { onChange(event.target.value); setDropdownOpen(true) }}
        />
        <button
          type="button"
          className="combobox-toggle"
          aria-label="Toggle location dropdown"
          aria-expanded={dropdownOpen}
          disabled={busy}
          onClick={() => setDropdownOpen(open => !open)}
        >
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        {dropdownOpen && (
          <ul className="location-dropdown" role="listbox" aria-label="Locations">
            {visibleLocations.map(loc => (
              <li key={loc}>
                <button
                  type="button"
                  role="option"
                  aria-selected={value.trim().toLowerCase() === loc.toLowerCase()}
                  className="location-option"
                  onClick={() => { onChange(loc); setDropdownOpen(false) }}
                >
                  <MapPin size={14} aria-hidden="true" />
                  <span>{loc}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="role-picker-actions mt-3">
        <button type="button" className="text-button" disabled={busy} onClick={onBack}>Change role</button>
        <button type="submit" className="button button-primary" disabled={busy || !value.trim()}>
          Continue <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    </form>
  )
}

const seniorityOptions = ['Intern', 'Junior', 'Mid-level', 'Senior', 'Lead', 'Staff']
const workSetupOptions = ['onsite', 'hybrid', 'remote', 'flexible']
const currencyOptions = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'CAD']

function parseSkillList(text) {
  return text.split(',').map(item => item.trim()).filter(Boolean)
}

function PreferenceFields({
  seniority, onSeniorityChange,
  workSetup, onWorkSetupChange,
  importance, onImportanceChange,
  currency, onCurrencyChange,
  mustSkills, onMustSkillsChange,
  prefSkills, onPrefSkillsChange,
}) {
  return (
    <div className="optional-fields">
      <div>
        <span className="field-label">Seniority</span>
        <div className="chip-row">
          {seniorityOptions.map(level => (
            <button key={level} type="button"
              className={`choice-chip ${seniority.trim().toLowerCase() === level.toLowerCase() ? 'is-selected' : ''}`}
              aria-pressed={seniority.trim().toLowerCase() === level.toLowerCase()}
              onClick={() => onSeniorityChange(seniority.trim().toLowerCase() === level.toLowerCase() ? '' : level)}>
              {level}
            </button>
          ))}
          <input className="compact-text-input" value={seniority} maxLength={40}
            placeholder="Custom (e.g., Principal)" aria-label="Custom seniority"
            onChange={event => onSeniorityChange(event.target.value)} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="field-label">Work setup</span>
          <div className="chip-row">
            {workSetupOptions.map(setup => (
              <button key={setup} type="button"
                className={`choice-chip ${workSetup === setup ? 'is-selected' : ''}`}
                aria-pressed={workSetup === setup}
                onClick={() => onWorkSetupChange(workSetup === setup ? '' : setup)}>
                {setup[0].toUpperCase() + setup.slice(1)}
              </button>
            ))}
          </div>
        </div>
        {workSetup && (
          <div>
            <span className="field-label">Work setup importance</span>
            <div className="chip-row">
              {['required', 'preferred'].map(mode => (
                <button key={mode} type="button"
                  className={`choice-chip ${importance === mode ? 'is-selected' : ''}`}
                  aria-pressed={importance === mode}
                  onClick={() => onImportanceChange(mode)}>
                  {mode[0].toUpperCase() + mode.slice(1)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div>
        <span className="field-label">Salary currency <span className="field-hint">Optional 3-letter code</span></span>
        <div className="chip-row">
          {currencyOptions.map(code => (
            <button key={code} type="button"
              className={`choice-chip ${currency.trim().toUpperCase() === code ? 'is-selected' : ''}`}
              aria-pressed={currency.trim().toUpperCase() === code}
              onClick={() => onCurrencyChange(currency.trim().toUpperCase() === code ? '' : code)}>
              {code}
            </button>
          ))}
          <input className="currency-input" value={currency} maxLength={3}
            placeholder="Other (e.g., AUD)" aria-label="Salary currency code"
            onChange={event => onCurrencyChange(event.target.value.toUpperCase())} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="field-label">Must-have skills <span className="field-hint">Comma-separated</span></span>
          <input value={mustSkills} placeholder="e.g., Python, SQL" onChange={event => onMustSkillsChange(event.target.value)} />
        </label>
        <label>
          <span className="field-label">Preferred skills <span className="field-hint">Comma-separated</span></span>
          <input value={prefSkills} placeholder="e.g., Docker, LangGraph" onChange={event => onPrefSkillsChange(event.target.value)} />
        </label>
      </div>
    </div>
  )
}

function OptionalDetailsCard({ profile = {}, remembered = {}, busy, onContinue }) {
  const [seniority, setSeniority] = useState(profile.seniority || '')
  const [workSetup, setWorkSetup] = useState(profile.work_setup || remembered.work_setup || '')
  const [importance, setImportance] = useState(profile.work_setup_importance || remembered.work_setup_importance || 'preferred')
  const [currency, setCurrency] = useState(profile.reporting_currency || remembered.reporting_currency || '')
  const [mustSkills, setMustSkills] = useState((profile.must_have_skills || []).join(', '))
  const [prefSkills, setPrefSkills] = useState((profile.preferred_skills || []).join(', '))

  function apply(event) {
    event.preventDefault()
    const payload = {}
    if (seniority.trim()) payload.seniority = seniority.trim()
    if (workSetup) {
      payload.work_setup = workSetup
      payload.work_setup_importance = importance
    }
    if (currency.trim()) payload.reporting_currency = currency.trim().toUpperCase()
    const required = parseSkillList(mustSkills)
    const preferred = parseSkillList(prefSkills)
    if (required.length) payload.must_have_skills = required
    if (preferred.length) payload.preferred_skills = preferred
    onContinue({ action: 'optional', optional: Object.keys(payload).length ? payload : null })
  }

  return (
    <form className="plan-card optional-card" onSubmit={apply}>
      <h2 className="plan-title" id="optional-heading" tabIndex={-1}>Optional hiring preferences</h2>
      <p className="plan-lead">Add any preferences below, or skip straight to building the search plan.</p>
      <fieldset disabled={busy}>
        <PreferenceFields
          seniority={seniority} onSeniorityChange={setSeniority}
          workSetup={workSetup} onWorkSetupChange={setWorkSetup}
          importance={importance} onImportanceChange={setImportance}
          currency={currency} onCurrencyChange={setCurrency}
          mustSkills={mustSkills} onMustSkillsChange={setMustSkills}
          prefSkills={prefSkills} onPrefSkillsChange={setPrefSkills}
        />
      </fieldset>
      <div className="review-actions flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="button button-secondary" disabled={busy}
          onClick={() => onContinue({ action: 'optional', optional: null })}>
          Skip &amp; build plan
        </button>
        <button type="submit" className="button button-primary" disabled={busy}>
          Apply &amp; build plan <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    </form>
  )
}

function PlanDetails({ plan }) {
  const [reveal, revealClass] = useReveal()
  const broadeningLabels = { similar_titles: 'Similar job titles', date_window: 'Longer date window' }
  const c = plan.constraints || {}
  const constraintParts = []
  if (c.seniority) constraintParts.push(c.seniority)
  if (c.work_setup) constraintParts.push(c.work_setup_importance ? `${c.work_setup} (${c.work_setup_importance})` : c.work_setup)
  if (c.must_have_skills?.length) constraintParts.push(`Must have: ${c.must_have_skills.join(', ')}`)
  if (c.preferred_skills?.length) constraintParts.push(`Preferred: ${c.preferred_skills.join(', ')}`)
  return (
    <div className={`plan-details ${revealClass}`} ref={reveal}>
      <div className="plan-facts grid gap-5 sm:grid-cols-2">
        <div><span className="field-label">Posting target</span><p>{plan.target_postings} high-confidence ads</p></div>
        <div><span className="field-label">Ways to broaden</span><p>{plan.allowed_broadening.map(value => broadeningLabels[value]).join(' or ')}</p></div>
        {constraintParts.length > 0 && (
          <div className="sm:col-span-2"><span className="field-label">Role preferences &amp; skills</span><p>{constraintParts.join(' · ')}</p></div>
        )}
      </div>
      <h2>What to look for in a posting</h2>
      <ul className="criteria">
        {plan.relevance_criteria.map((criterion, index) => <li key={index}>{criterion}</li>)}
      </ul>
    </div>
  )
}

function Review({ plan, profile = {}, busy, onContinue }) {
  const constraints = plan.constraints || {}
  const initial = {
    primary_title: plan.primary_title,
    geography: plan.scope.geography,
    date_window_days: String(plan.scope.date_window_days),
    target_postings: String(plan.target_postings || 30),
    similar_titles: plan.similar_titles.join('\n'),
    relevance_criteria: plan.relevance_criteria.join('\n'),
    seniority: constraints.seniority || '',
    work_setup: constraints.work_setup || '',
    work_setup_importance: constraints.work_setup_importance || 'preferred',
    must_have_skills: (constraints.must_have_skills || []).join(', '),
    preferred_skills: (constraints.preferred_skills || []).join(', '),
    reporting_currency: profile.reporting_currency || '',
  }
  const [fields, setFields] = useState(initial)
  const [validationError, setValidationError] = useState('')
  function setFieldValue(name, value) {
    setFields(current => ({ ...current, [name]: value }))
    setValidationError('')
  }
  function updateField(event) {
    setFieldValue(event.target.name, event.target.value)
  }
  function approve(event) {
    event.preventDefault()
    const variants = fields.similar_titles.split('\n').map(title => title.trim()).filter(Boolean)
    const criteria = fields.relevance_criteria.split('\n').map(item => item.trim()).filter(Boolean)
    const target = Number(fields.target_postings)
    const cleanCurrency = fields.reporting_currency.trim().toUpperCase()
    if (!fields.primary_title.trim() || !fields.geography.trim() || variants.length > 5) {
      setValidationError('Enter a title and location, with up to five similar titles.')
      return
    }
    if (!Number.isInteger(target) || target < 1 || target > 200) {
      setValidationError('Enter a posting target between 1 and 200.')
      return
    }
    if (criteria.length < 1 || criteria.length > 6) {
      setValidationError('Enter between 1 and 6 criteria for what to look for in a posting.')
      return
    }
    if (cleanCurrency && !/^[A-Z]{3}$/.test(cleanCurrency)) {
      setValidationError('Enter a 3-letter currency code (for example, INR or USD) or leave it blank.')
      return
    }
    const mustSkills = parseSkillList(fields.must_have_skills)
    const prefSkills = parseSkillList(fields.preferred_skills)
    const edits = {
      primary_title: fields.primary_title.trim(),
      geography: fields.geography.trim(),
      date_window_days: Number(fields.date_window_days),
      target_postings: target,
      similar_titles: variants,
      relevance_criteria: criteria,
      seniority: fields.seniority.trim() || null,
      work_setup: fields.work_setup || null,
      work_setup_importance: fields.work_setup ? fields.work_setup_importance : null,
      must_have_skills: mustSkills.length ? mustSkills : null,
      preferred_skills: prefSkills.length ? prefSkills : null,
      reporting_currency: cleanCurrency || null,
    }
    const changed = Object.keys(fields).some(key => fields[key] !== initial[key])
    onContinue(changed ? { action: 'edit', edits } : { action: 'approve' })
  }
  return (
    <section className="plan-card" aria-labelledby="review-heading">
      <h2 className="plan-title" id="review-heading" tabIndex={-1}>Review your search plan</h2>
      <p className="plan-lead">Edit the titles, scope, posting target, criteria, or hiring preferences before approving.</p>
      <form className="review-form" onSubmit={approve}>
        <fieldset disabled={busy} className="grid gap-5 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className="field-label">Primary job title</span>
            <input name="primary_title" value={fields.primary_title} onChange={updateField} required />
          </label>
          <label><span className="field-label">Search location</span>
            <input name="geography" value={fields.geography} onChange={updateField} required />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label><span className="field-label">Date window (days)</span>
              <input name="date_window_days" type="number" min="1" step="1" value={fields.date_window_days} onChange={updateField} required />
            </label>
            <label><span className="field-label">Posting target</span>
              <input name="target_postings" type="number" min="1" max="200" step="1" value={fields.target_postings} onChange={updateField} required />
            </label>
          </div>
          <label className="sm:col-span-2"><span className="field-label">Similar titles <span className="field-hint">One per line (max 5)</span></span>
            <textarea name="similar_titles" rows={3} value={fields.similar_titles} onChange={updateField} />
          </label>
          <label className="sm:col-span-2"><span className="field-label">What to look for in a posting <span className="field-hint">One criterion per line (1–6)</span></span>
            <textarea name="relevance_criteria" rows={4} value={fields.relevance_criteria} onChange={updateField} required />
          </label>
          <div className="review-subsection sm:col-span-2">
            <h3 className="review-subsection-title">Role preferences &amp; skills</h3>
            <PreferenceFields
              seniority={fields.seniority} onSeniorityChange={val => setFieldValue('seniority', val)}
              workSetup={fields.work_setup} onWorkSetupChange={val => setFieldValue('work_setup', val)}
              importance={fields.work_setup_importance} onImportanceChange={val => setFieldValue('work_setup_importance', val)}
              currency={fields.reporting_currency} onCurrencyChange={val => setFieldValue('reporting_currency', val)}
              mustSkills={fields.must_have_skills} onMustSkillsChange={val => setFieldValue('must_have_skills', val)}
              prefSkills={fields.preferred_skills} onPrefSkillsChange={val => setFieldValue('preferred_skills', val)}
            />
          </div>
        </fieldset>
        {validationError && <p className="inline-error" role="alert">{validationError}</p>}
        <div className="review-actions flex flex-wrap items-center justify-between gap-4">
          <button type="button" className="text-button" onClick={() => onContinue({ action: 'cancel' })} disabled={busy}>Cancel plan</button>
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Approve search plan'}<Check size={18} aria-hidden="true" /></button>
        </div>
      </form>
    </section>
  )
}

function downloadText(content, filename, mime = 'text/plain') {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type: mime }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function downloadJson(data, filename) {
  downloadText(JSON.stringify(data, null, 2), filename, 'application/json')
}

function safeUrl(value) {
  if (!value) return null
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null
  } catch {
    return null
  }
}

function formatPostedDate(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatSalary(posting) {
  if (posting.salary_text) return posting.salary_text
  const hasMin = typeof posting.salary_min === 'number'
  const hasMax = typeof posting.salary_max === 'number'
  if (!hasMin && !hasMax) return null
  const range = hasMin && hasMax && posting.salary_min !== posting.salary_max
    ? `${posting.salary_min.toLocaleString()}–${posting.salary_max.toLocaleString()}`
    : (hasMin ? posting.salary_min : posting.salary_max).toLocaleString()
  return posting.salary_period ? `${range} / ${posting.salary_period.toLowerCase()}` : range
}

function formatMoney(amount, currency = 'USD') {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—'
  if (currency === 'INR' && amount >= 100000) {
    const lakhs = amount / 100000
    const formatted = Number.isInteger(lakhs) ? String(lakhs) : lakhs.toFixed(1).replace(/\.0$/, '')
    return `₹${formatted}L`
  }
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
      style: 'currency', currency, maximumFractionDigits: 0,
    }).format(amount)
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString()}`
  }
}

const stopReasonCopy = {
  user_stopped: { tone: 'neutral', label: 'Stopped by you', detail: 'The search stopped. Any postings collected so far are shown below.' },
  target_reached: { tone: 'success', label: 'Target reached', detail: 'Collected enough high-confidence matches to satisfy your search plan.' },
  page_budget: { tone: 'neutral', label: 'Search limit reached', detail: 'Stopped at the internal search safety limit.' },
  search_exhausted: { tone: 'neutral', label: 'Search exhausted', detail: 'Checked all available pages and planned broadening rounds.' },
  ambiguous_location: { tone: 'warning', label: 'Location needs country clarification', detail: 'The search location could refer to multiple countries. Specify the country and run again.' },
  missing_key: { tone: 'warning', label: 'JSearch API key missing', detail: 'Set JSEARCH_API_KEY in .env on the server to fetch live job postings.' },
  not_subscribed: { tone: 'warning', label: 'JSearch subscription required', detail: 'The configured OpenWeb Ninja key needs an active JSearch subscription.' },
  rate_limit: { tone: 'warning', label: 'Rate limit reached', detail: 'JSearch reached its rate limit or quota. Any postings already collected are preserved below.' },
  timeout: { tone: 'warning', label: 'Request timed out', detail: 'JSearch timed out. Any postings already collected are preserved below.' },
  api_error: { tone: 'warning', label: 'Jobs API error', detail: 'Could not complete the JSearch request. Any postings collected so far are preserved below.' },
  invalid_response: { tone: 'warning', label: 'Unreadable API response', detail: 'JSearch returned an unexpected response format.' },
  tool_unavailable: { tone: 'warning', label: 'Search tool unavailable', detail: 'Could not select a valid search action for this location.' },
}

const roundLabels = {
  initial: 'Initial search',
  similar_titles: 'Similar title',
  date_window: 'Wider date window',
}

const tierLabels = {
  clear: 'High',
  possible: 'Medium',
  unrelated: 'Low',
}

function SearchProgressCard({ progress, similar, stopPending, onStop }) {
  const stopping = stopPending || progress?.stopping

  return (
    <section className="plan-card" aria-labelledby="search-progress-heading">
      <div className="retrieval-header">
        <div>
          <h2 className="plan-title" id="search-progress-heading">
            {similar ? 'Searching for similar postings' : 'Searching job postings'}
          </h2>
          <p className="plan-lead" role="status">
            {stopping ? 'Stopping after the work already in progress…'
              : 'Finding jobs and checking how well they fit…'}
          </p>
        </div>
        <button type="button" className="button button-secondary" disabled={!progress || stopping} onClick={onStop}>
          {stopping ? 'Stopping…' : 'Stop search'}
        </button>
      </div>
      <dl className="retrieval-metrics retrieval-metrics-3" aria-live="polite" aria-label="Postings found so far">
        {Object.entries(tierLabels).map(([tier, label]) => (
          <div key={tier} className={`metric-box ${tier === 'clear' ? 'metric-clear' : ''}`}>
            <dt>{label} confidence</dt>
            <dd>{progress?.counts?.[tier] ?? 0}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

const POSTINGS_PER_PAGE = 6
const commonRoleSkills = [
  'Python', 'SQL', 'Excel', 'Power BI', 'Tableau', 'R', 'Java', 'TypeScript', 'JavaScript',
  'React', 'Node.js', 'AWS', 'GCP', 'Azure', 'Docker', 'Kubernetes', 'LangChain', 'LangGraph',
  'RAG', 'Machine Learning', 'LLM', 'GenAI', 'Spark', 'Snowflake', 'Airflow', 'ETL', 'dbt',
  'Salesforce', 'HubSpot', 'CRM', 'B2B Sales', 'SaaS', 'Outbound', 'Prospecting', 'Cold Calling',
  'Lead Generation', 'Account Management', 'Negotiation', 'Pipeline Management',
  'Google Ads', 'Meta Ads', 'SEO', 'SEM', 'Google Analytics', 'Content Marketing', 'ROAS',
  'Figma', 'Wireframing', 'Prototyping', 'UI/UX', 'Adobe', 'HTML', 'CSS', 'Webflow',
  'Project Management', 'Agile', 'Stakeholder Management', 'Financial Modeling', 'SAP',
]

function detectWorkMode(posting, match) {
  if (match?.work_mode) return match.work_mode[0].toUpperCase() + match.work_mode.slice(1)
  if (posting.is_remote === true) return 'Remote'
  const text = `${posting.title || ''}\n${posting.description || ''}`
  if (/\bhybrid\b/i.test(text)) return 'Hybrid'
  if (/\b(?:fully remote|work from home|wfh|remote)\b/i.test(text)) return 'Remote'
  if (/\b(?:on[- ]?site|in[- ]?office|work from office)\b/i.test(text) || posting.is_remote === false) return 'Onsite'
  return null
}

function employerMonogram(name) {
  const words = (name || 'Job').replace(/[^\w\s]/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase()
  return (words[0] || 'JB').slice(0, 2).toUpperCase()
}

function employerToneIndex(name) {
  let hash = 0
  for (const ch of (name || '')) hash = (hash * 31 + ch.charCodeAt(0)) % 4
  return hash
}

function formatCompactLocation(location, country) {
  const raw = (location || country || '').trim()
  if (!raw) return null
  const parts = raw.split(',').map(part => part.trim()).filter(Boolean)
  if (parts.length >= 2 && parts[0].length <= 22) return parts[0]
  return raw.length > 24 ? `${raw.slice(0, 22)}…` : raw
}

function formatCardDate(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const diffDays = Math.floor((Date.now() - date.getTime()) / 86400000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return '1 day ago'
  if (diffDays > 1 && diffDays <= 30) return `${diffDays} days ago`
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function extractPostingSkills(posting, match, plan) {
  if (Array.isArray(match?.key_skills) && match.key_skills.length > 0) {
    return match.key_skills.slice(0, 5)
  }
  const ad = `${posting.title || ''}\n${posting.description || ''}`
  const candidates = [
    ...(plan?.constraints?.must_have_skills || []),
    ...(plan?.constraints?.preferred_skills || []),
    ...commonRoleSkills,
  ]
  const found = []
  const seen = new Set()
  for (const raw of candidates) {
    const skill = raw.trim()
    const key = skill.toLowerCase()
    if (!skill || seen.has(key)) continue
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`(?<!\\w)${escaped}(?!\\w)`, 'i').test(ad)) {
      seen.add(key)
      found.push(skill)
      if (found.length >= 5) break
    }
  }
  return found
}

function Approved({ plan, busy, fetching, savingPlan, planSaved, jobSearch, onFetch, onReopenReview, onSavePlan }) {
  const edited = plan.scope.geography !== plan.original_scope.geography
    || plan.scope.date_window_days !== plan.original_scope.date_window_days

  return (
    <section className="plan-card approved-card" aria-labelledby="approved-heading">
      <h2 className="plan-title" id="approved-heading" tabIndex={-1}><Check size={22} aria-hidden="true" /> Search plan ready</h2>
      <div className="approved-scope">
        <h2>{plan.primary_title}</h2>
        <p className="flex items-center gap-2"><MapPin size={17} aria-hidden="true" />{plan.scope.geography}, past {plan.scope.date_window_days} days</p>
        {edited && <p className="original-scope">Original scope was {plan.original_scope.geography}, past {plan.original_scope.date_window_days} days.</p>}
        {plan.similar_titles.length > 0 && <p className="approved-variants">Also search for {plan.similar_titles.join(', ')}.</p>}
      </div>
      <PlanDetails plan={plan} />
      <div className="fetch-bar">
        <button type="button" className="text-button inline-flex items-center gap-1.5" disabled={busy} onClick={onReopenReview}>
          <Pencil size={15} aria-hidden="true" />Review / edit plan again
        </button>
        <div className="fetch-actions">
          <button type="button" className="button button-secondary" disabled={busy || savingPlan}
            onClick={() => onSavePlan(plan)}>
            {planSaved ? <Check size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}
            {savingPlan ? 'Saving plan…' : (planSaved ? 'Saved to Search plans' : 'Save search plan')}
          </button>
          <button type="button" className="button button-primary" disabled={busy} onClick={() => onFetch({})}>
            {jobSearch ? <RefreshCw size={18} aria-hidden="true" /> : <Search size={18} aria-hidden="true" />}
            {fetching ? 'Searching postings…' : (jobSearch ? 'Re-fetch postings' : 'Fetch job postings')}
          </button>
        </div>
      </div>
    </section>
  )
}

function JobSearchResults({
  plan, jobSearch, busy, fetching, analyzing, marketAnalysis,
  selectedIds, onToggleSelect, onFetch, onAnalyze,
  headingId = 'retrieval-heading',
  headingTitle = 'Job postings gathered',
  hideAmbLocationForm = false,
}) {
  const counts = jobSearch.counts || { clear: 0, possible: 0, unrelated: 0 }
  const postings = jobSearch.postings || []
  const rounds = jobSearch.rounds || []
  const notes = jobSearch.notes || []
  const [tierFilter, setTierFilter] = useState(() => (counts.clear > 0 ? 'clear' : 'all'))
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [inspectedId, setInspectedId] = useState(null)
  const [clarifiedPlace, setClarifiedPlace] = useState(jobSearch.geography || plan.scope.geography)
  const [placeError, setPlaceError] = useState('')
  const toolbarRef = useRef(null)

  useEffect(() => {
    setClarifiedPlace(jobSearch.geography || plan.scope.geography)
    setTierFilter(counts.clear > 0 ? 'clear' : 'all')
    setSearchQuery('')
    setPage(1)
    setInspectedId(null)
  }, [jobSearch])

  useEffect(() => {
    setPage(1)
    setInspectedId(null)
  }, [tierFilter, searchQuery])

  const statusInfo = stopReasonCopy[jobSearch.stop_reason] || {
    tone: 'neutral',
    label: jobSearch.stop_reason || 'Fetch complete',
    detail: 'Job retrieval finished.',
  }
  const needle = searchQuery.trim().toLowerCase()
  const tierFiltered = tierFilter === 'all' ? postings : postings.filter(row => row.match?.tier === tierFilter)
  const filtered = !needle ? tierFiltered : tierFiltered.filter(({ posting, match }) => {
    const skills = extractPostingSkills(posting, match, plan).join(' ')
    const hay = `${posting.title || ''} ${posting.employer || ''} ${posting.location || ''} ${skills}`.toLowerCase()
    return hay.includes(needle)
  })
  const totalPages = Math.max(1, Math.ceil(filtered.length / POSTINGS_PER_PAGE))
  const safePage = Math.min(page, totalPages)
  const startIndex = (safePage - 1) * POSTINGS_PER_PAGE
  const paged = filtered.slice(startIndex, startIndex + POSTINGS_PER_PAGE)
  const inspectedRow = inspectedId ? paged.find(row => row.posting.id === inspectedId) || null : null
  const usedGeography = jobSearch.geography || plan.scope.geography

  function goToPage(nextPage) {
    setPage(nextPage)
    setInspectedId(null)
    toolbarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  function clarifyLocation(event) {
    event.preventDefault()
    const place = clarifiedPlace.trim()
    if (!place) {
      setPlaceError('Enter a city and country (for example, Pune, India).')
      return
    }
    setPlaceError('')
    onFetch({ geography: place })
  }

  return (
    <section className="plan-card retrieval-card" aria-labelledby={headingId}>
      <div className="retrieval-header">
        <div>
          <h2 className="plan-title" id={headingId} tabIndex={-1}>
            <Search size={22} aria-hidden="true" /> {headingTitle}
          </h2>
          <p className="plan-lead">
            Searched {usedGeography} · {postings.length} {postings.length === 1 ? 'posting' : 'postings'} gathered
          </p>
        </div>
        <span className={`status-pill status-${statusInfo.tone}`}>{statusInfo.label}</span>
      </div>

      <p className={`retrieval-banner banner-${statusInfo.tone}`}>{statusInfo.detail}</p>

      {!hideAmbLocationForm && jobSearch.stop_reason === 'ambiguous_location' && (
        <form className="clarify-location-form" onSubmit={clarifyLocation}>
          <label>
            <span className="field-label">Clarify search location with country</span>
            <div className="clarify-location-row">
              <input value={clarifiedPlace} disabled={busy} placeholder="e.g., Pune, India or Austin, TX, USA"
                onChange={event => { setClarifiedPlace(event.target.value); setPlaceError('') }} />
              <button type="submit" className="button button-primary" disabled={busy}>
                {fetching ? 'Searching…' : 'Search location'}
              </button>
            </div>
          </label>
          {placeError && <p className="inline-error mt-2" role="alert">{placeError}</p>}
        </form>
      )}

      <dl className="retrieval-metrics retrieval-metrics-3">
        <div className="metric-box metric-clear">
          <dt>High confidence</dt>
          <dd>{counts.clear} <span className="metric-sub">/ {plan.target_postings} target</span></dd>
        </div>
        <div className="metric-box">
          <dt>Medium confidence</dt>
          <dd>{counts.possible}</dd>
        </div>
        <div className="metric-box">
          <dt>Low confidence</dt>
          <dd>{counts.unrelated}</dd>
        </div>
      </dl>

      {rounds.length > 0 && (
        <div className="retrieval-section">
          <h3>Search rounds</h3>
          <ol className="rounds-list">
            {rounds.map((round, index) => (
              <li key={`${round.dimension}-${index}`} className="round-chip">
                <span className="round-kind">{roundLabels[round.dimension] || round.dimension}</span>
                <span>{round.title} · past {round.days} days</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {notes.length > 0 && (
        <div className="retrieval-section">
          <h3>Search notes</h3>
          <ul className="notes-list">
            {notes.map((note, index) => <li key={index}>{note}</li>)}
          </ul>
        </div>
      )}

      <div className="retrieval-toolbar" ref={toolbarRef}>
        <div className="tier-tabs" role="group" aria-label="Filter postings by confidence">
          {[
            ['all', 'All', postings.length],
            ['clear', 'High', counts.clear],
            ['possible', 'Medium', counts.possible],
            ['unrelated', 'Low', counts.unrelated],
          ].map(([key, label, count]) => (
            <button key={key} type="button" className={`tier-tab ${tierFilter === key ? 'is-active' : ''}`}
              aria-pressed={tierFilter === key} onClick={() => setTierFilter(key)}>
              {label} <span>({count})</span>
            </button>
          ))}
        </div>
        <div className="retrieval-toolbar-actions">
          <div className="posting-filter-box">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              placeholder="Filter title, company, skill…"
              aria-label="Filter postings by title, company, or skill"
              onChange={event => setSearchQuery(event.target.value)}
            />
          </div>
          <button type="button" className="button button-primary" disabled={busy} onClick={onAnalyze}>
            <BarChart3 size={17} aria-hidden="true" />
            {analyzing ? 'Analyzing market…' : (marketAnalysis ? 'Re-analyze market' : 'Analyze market')}
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="postings-empty">
          {postings.length === 0
            ? 'No job postings were collected in this run.'
            : (needle ? `No postings matching “${searchQuery}”.` : `No postings with ${tierLabels[tierFilter] || tierFilter} confidence.`)}
        </p>
      ) : (
        <>
          <ul className="postings-grid">
            {paged.map(({ posting, match, search_round: round }) => {
              const url = safeUrl(posting.apply_url)
              const salary = formatSalary(posting) || match?.pay_highlight || null
              const workMode = detectWorkMode(posting, match)
              const skills = extractPostingSkills(posting, match, plan)
              const shortLocation = formatCompactLocation(posting.location, posting.country)
              const dateLabel = formatCardDate(posting.posted_at)
              const tier = match?.tier || 'possible'
              const selected = selectedIds.has(posting.id)
              const inspecting = inspectedRow?.posting.id === posting.id
              const tone = employerToneIndex(posting.employer)
              return (
                <li key={posting.id} className={`job-tile ${selected ? 'is-selected' : ''} ${inspecting ? 'is-inspecting' : ''}`}>
                  <div className="job-tile-top">
                    <span className={`job-monogram monogram-tone-${tone}`} aria-hidden="true">
                      {employerMonogram(posting.employer)}
                    </span>
                    <span className={`tier-badge tier-${tier}`}>{tierLabels[tier] || tier}</span>
                  </div>

                  <p className="job-tile-company">{posting.employer || 'Employer unlisted'}</p>

                  <h4 className="job-tile-title">
                    <span>{posting.title}</span>
                    {tier === 'clear' && <CircleCheck size={15} className="job-verified-icon" aria-label="High-confidence match" />}
                  </h4>

                  <div className="job-tile-pills">
                    {shortLocation && <span className="job-pill">{shortLocation}</span>}
                    {workMode && <span className="job-pill job-pill-mode">{workMode}</span>}
                    {dateLabel && <span className="job-pill">{dateLabel}</span>}
                  </div>

                  {skills.length > 0 && (
                    <div className="job-tile-skills" aria-label="Key skills required">
                      {skills.slice(0, 3).map(skill => (
                        <span key={skill} className="job-skill-chip">{skill}</span>
                      ))}
                      {skills.length > 3 && <span className="job-skill-more">+{skills.length - 3}</span>}
                    </div>
                  )}

                  <div className="job-tile-spacer" />

                  <button
                    type="button"
                    className={`job-details-toggle ${inspecting ? 'is-active' : ''}`}
                    aria-expanded={inspecting}
                    onClick={() => setInspectedId(cur => (cur === posting.id ? null : posting.id))}
                  >
                    {inspecting ? 'Hide details' : 'Why matched & details'}
                  </button>

                  <div className="job-tile-footer">
                    <span className={`job-tile-pay ${salary ? '' : 'is-unlisted'}`}>
                      {salary || 'Pay unlisted'}
                    </span>
                    <div className="job-tile-actions">
                      <button
                        type="button"
                        className={`job-select-circle ${selected ? 'is-selected' : ''}`}
                        aria-pressed={selected}
                        aria-label={selected ? `Remove ${posting.title} from selection` : `Select ${posting.title} for similar search`}
                        title={selected ? 'Selected for similar search' : 'Select for similar search'}
                        disabled={busy}
                        onClick={() => onToggleSelect(posting)}
                      >
                        {selected ? <Check size={15} strokeWidth={2.5} aria-hidden="true" /> : <Paperclip size={14} aria-hidden="true" />}
                      </button>
                      {url ? (
                        <a className="job-apply-pill" href={url} target="_blank" rel="noopener noreferrer">
                          Open <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          className="job-apply-pill"
                          onClick={() => setInspectedId(cur => (cur === posting.id ? null : posting.id))}
                        >
                          Details
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>

          {inspectedRow && (
            <div className="job-inspector" role="region" aria-label={`Details for ${inspectedRow.posting.title}`}>
              <div className="job-inspector-head">
                <div>
                  <h4 className="job-inspector-title">{inspectedRow.posting.title}</h4>
                  <p className="job-inspector-meta">
                    {[
                      inspectedRow.posting.employer,
                      [inspectedRow.posting.location, inspectedRow.posting.country].filter(Boolean).join(', '),
                      formatPostedDate(inspectedRow.posting.posted_at) ? `Posted ${formatPostedDate(inspectedRow.posting.posted_at)}` : null,
                      inspectedRow.search_round ? `${roundLabels[inspectedRow.search_round.dimension] || inspectedRow.search_round.dimension}: ${inspectedRow.search_round.title}` : null,
                    ].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button type="button" className="job-inspector-close" aria-label="Close posting details" onClick={() => setInspectedId(null)}>
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              {inspectedRow.match?.reason && <p className="job-inspector-reason">{inspectedRow.match.reason}</p>}
              {inspectedRow.match?.evidence && <p className="posting-evidence">“{inspectedRow.match.evidence}”</p>}
              {extractPostingSkills(inspectedRow.posting, inspectedRow.match, plan).length > 0 && (
                <div className="job-tile-skills mt-2">
                  {extractPostingSkills(inspectedRow.posting, inspectedRow.match, plan).map(skill => (
                    <span key={skill} className="job-skill-chip">{skill}</span>
                  ))}
                </div>
              )}
              {inspectedRow.posting.description && (
                <p className="job-inspector-desc">{inspectedRow.posting.description}</p>
              )}
            </div>
          )}

          {totalPages > 1 && (
            <nav className="postings-pagination-center" aria-label="Job postings pages">
              <button type="button" className="page-circle-btn" disabled={safePage <= 1}
                aria-label="Previous postings page"
                onClick={() => goToPage(safePage - 1)}>
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <span className="pagination-counter">{safePage} / {totalPages} · {filtered.length} jobs</span>
              <button type="button" className="page-circle-btn" disabled={safePage >= totalPages}
                aria-label="Next postings page"
                onClick={() => goToPage(safePage + 1)}>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  )
}

function SimilarSearchDock({ selected, defaultTarget, busy, searchingSimilar, onRemove, onClear, onSubmit }) {
  const [note, setNote] = useState('')
  const [target, setTarget] = useState(String(defaultTarget))

  useEffect(() => {
    setTarget(String(defaultTarget))
  }, [defaultTarget])

  function submit(event) {
    event.preventDefault()
    const parsed = Number(target)
    const count = Number.isInteger(parsed) && parsed >= 1 && parsed <= 100 ? parsed : defaultTarget
    onSubmit({
      posting_ids: selected.map(item => item.id),
      target_postings: count,
      note: note.trim() || null,
    })
    setNote('')
  }

  return (
    <div className="composer-dock">
      <form className="composer attachment-composer" onSubmit={submit}>
        <div className="attachment-strip" aria-label="Selected jobs attached for similar search">
          {selected.map(item => (
            <span key={item.id} className="attachment-chip">
              <Paperclip size={13} aria-hidden="true" />
              <span className="attachment-title">{item.title}{item.employer ? ` · ${item.employer}` : ''}</span>
              <button type="button" aria-label={`Remove ${item.title}`} disabled={busy} onClick={() => onRemove(item.id)}>
                <X size={13} aria-hidden="true" />
              </button>
            </span>
          ))}
          <button type="button" className="attachment-clear" disabled={busy} onClick={onClear}>Clear</button>
        </div>
        <div className="attachment-controls">
          <input
            value={note}
            disabled={busy}
            placeholder="Optional instruction (e.g., Find more like these focused on agentic workflows)…"
            onChange={event => setNote(event.target.value)}
          />
          <label className="similar-target">
            <span>Target</span>
            <input type="number" min="1" max="100" step="1" value={target} disabled={busy}
              onChange={event => setTarget(event.target.value)} />
          </label>
          <button type="submit" className="button button-primary" disabled={busy}>
            <Search size={16} aria-hidden="true" />
            {searchingSimilar ? 'Searching similar…' : 'Find similar jobs'}
          </button>
        </div>
      </form>
    </div>
  )
}

function MarketAnalysisResults({ runId, analysis, busy, briefing, marketBrief, onGenerateBrief }) {
  const coverage = analysis.coverage || {}
  const demand = analysis.demand || {}
  const comp = analysis.compensation || {}
  const skills = analysis.skills || []
  const limitations = analysis.limitations || []
  const records = analysis.records || []
  const searchNotes = analysis.search_context?.notes || []
  const isReady = analysis.status === 'ready'
  const clearCount = coverage.clear_count || 0
  const maxSkillCount = skills.reduce((best, item) => Math.max(best, item.count || 0), 0) || 1
  const [showAllSkills, setShowAllSkills] = useState(false)
  const visibleSkills = showAllSkills ? skills : skills.slice(0, 12)
  const disclosedPct = Math.round((comp.disclosed_rate || 0) * 100)

  return (
    <section className="plan-card analysis-card" aria-labelledby="analysis-heading">
      <div className="retrieval-header">
        <div>
          <h2 className="plan-title" id="analysis-heading" tabIndex={-1}>
            <BarChart3 size={22} aria-hidden="true" /> Market analysis
          </h2>
          <p className="plan-lead">
            Analyzed {coverage.total_analyzed || 0} relevant postings
            {coverage.batch_count > 1 ? ` across ${coverage.batch_count} batches` : ''}:
            {' '}{clearCount} high-confidence {clearCount === 1 ? 'match' : 'matches'}
            {coverage.possible_count ? ` and ${coverage.possible_count} medium-confidence` : ''}.
          </p>
        </div>
        <span className={`status-pill ${isReady ? 'status-success' : 'status-warning'}`}>
          {isReady ? 'Evidence ready' : 'Insufficient evidence'}
        </span>
      </div>

      <div className="analysis-section">
        <div className="analysis-section-head">
          <h3>Demand &amp; volume</h3>
          <span>{demand.known_date_count || 0} with posting dates</span>
        </div>
        <dl className="retrieval-metrics">
          <div className="metric-box metric-clear">
            <dt>High-confidence ads</dt>
            <dd>{demand.total_matching || 0}</dd>
          </div>
          <div className="metric-box">
            <dt>Unique employers</dt>
            <dd>{demand.unique_employers || 0}</dd>
          </div>
          <div className="metric-box">
            <dt>Past 14 days</dt>
            <dd>{demand.recent_14d_count || 0}</dd>
          </div>
          <div className="metric-box">
            <dt>Past 7 days</dt>
            <dd>{demand.recent_7d_count || 0}</dd>
          </div>
        </dl>

        {demand.top_employers?.length > 0 && (
          <div className="analysis-subsection">
            <h4>Top hiring employers</h4>
            <ul className="employer-list">
              {demand.top_employers.slice(0, 8).map(item => (
                <li key={item.employer} className="employer-row">
                  <span className="employer-name">{item.employer}</span>
                  <span className="employer-count">
                    {item.count} {item.count === 1 ? 'ad' : 'ads'}
                    {item.possible_count > 0 ? ` (+${item.possible_count} medium)` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="analysis-section">
        <div className="analysis-section-head">
          <h3>Compensation ({comp.currency || 'USD'} / {comp.period || 'year'})</h3>
          <span>{comp.disclosed_count || 0} of {comp.sample_size || 0} disclosed ({disclosedPct}%)</span>
        </div>

        {comp.median !== null && comp.median !== undefined ? (
          <dl className="retrieval-metrics">
            <div className="metric-box metric-clear">
              <dt>Median midpoint</dt>
              <dd>{formatMoney(comp.median, comp.currency)}</dd>
            </div>
            <div className="metric-box">
              <dt>Middle 50% (P25–P75)</dt>
              <dd className="metric-range">{formatMoney(comp.p25, comp.currency)} – {formatMoney(comp.p75, comp.currency)}</dd>
            </div>
            <div className="metric-box">
              <dt>Comparable sample</dt>
              <dd>{comp.comparable_count} <span className="metric-sub">/ {comp.sample_size}</span></dd>
            </div>
            <div className="metric-box">
              <dt>Observed range</dt>
              <dd className="metric-range">{formatMoney(comp.min_midpoint, comp.currency)} – {formatMoney(comp.max_midpoint, comp.currency)}</dd>
            </div>
          </dl>
        ) : (
          <p className="analysis-empty">
            No comparable annual salary figures could be computed from clear postings
            {comp.unclear_period_count ? ` (${comp.unclear_period_count} disclosed pay with an unclear period)` : ''}.
          </p>
        )}

        {comp.possible_comparable_count > 0 && (
          <p className="analysis-footnote">
            Lower-confidence possible matches: {comp.possible_comparable_count} comparable posting(s),
            median {formatMoney(comp.possible_median, comp.currency)} / yr.
          </p>
        )}
      </div>

      <div className="analysis-section">
        <div className="analysis-section-head">
          <h3>Top skills (counted once per posting)</h3>
          <span>{skills.length} distinct skills</span>
        </div>

        {skills.length === 0 ? (
          <p className="analysis-empty">No verified skill mentions extracted across the analyzed postings.</p>
        ) : (
          <>
            <ul className="skills-list">
              {visibleSkills.map(item => {
                const widthPct = Math.max(6, Math.round(((item.count || 0) / maxSkillCount) * 100))
                const sharePct = clearCount ? Math.round((item.share || 0) * 100) : 0
                return (
                  <li key={item.skill} className="skill-row">
                    <div className="skill-head">
                      <span className="skill-name">{item.skill}</span>
                      <span className="skill-meta">
                        <strong>{item.count}</strong>{clearCount ? ` / ${clearCount} (${sharePct}%)` : ''}
                        {item.required_count > 0 && <span className="skill-tag">{item.required_count} req</span>}
                        {item.preferred_count > 0 && <span className="skill-tag">{item.preferred_count} pref</span>}
                        {item.possible_count > 0 && <span className="skill-tag">+{item.possible_count} medium</span>}
                      </span>
                    </div>
                    <div className="skill-bar-track" aria-hidden="true">
                      <div className="skill-bar-fill" style={{ width: `${widthPct}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
            {skills.length > 12 && (
              <button type="button" className="text-button mt-2" onClick={() => setShowAllSkills(open => !open)}>
                {showAllSkills ? 'Show top 12 skills' : `Show all ${skills.length} skills`}
              </button>
            )}
          </>
        )}
      </div>

      {(limitations.length > 0 || searchNotes.length > 0) && (
        <div className="analysis-section">
          <h3>Coverage &amp; limitations</h3>
          <ul className="notes-list">
            {limitations.map((item, index) => <li key={`lim-${index}`}>{item}</li>)}
            {searchNotes.map((note, index) => <li key={`note-${index}`}>{note}</li>)}
          </ul>
        </div>
      )}

      <div className="retrieval-toolbar">
        {records.length > 0 ? (
          <details className="records-drawer">
            <summary>Inspect {records.length} extracted posting records</summary>
            <ul className="records-list">
              {records.map(rec => (
                <li key={rec.posting_id} className="record-item">
                  <div className="record-head">
                    <strong>{rec.title}</strong>
                    <span className={`tier-badge tier-${rec.match_tier}`}>{tierLabels[rec.match_tier] || rec.match_tier}</span>
                  </div>
                  <p className="record-meta">
                    {[rec.employer, rec.salary?.raw_text || (rec.salary?.comparable ? `${formatMoney(rec.salary.annual_midpoint, rec.salary.currency)}/yr` : null)]
                      .filter(Boolean).join(' · ') || 'No employer or salary metadata'}
                  </p>
                  {rec.skills?.length > 0 && (
                    <p className="record-skills">Skills: {rec.skills.map(s => s.name).join(', ')}</p>
                  )}
                  {rec.supporting_quotes?.length > 0 && (
                    <blockquote className="posting-evidence">“{rec.supporting_quotes[0]}”</blockquote>
                  )}
                </li>
              ))}
            </ul>
          </details>
        ) : <span />}
        <div className="retrieval-toolbar-actions">
          <a className="button button-secondary" href={apiUrl(`/api/runs/${runId}/analysis/export.xlsx`)} download="talent-scout-market-analysis.xlsx">
            <ArrowDownToLine size={17} aria-hidden="true" />Download Excel (.xlsx)
          </a>
          <button type="button" className="button button-primary" disabled={busy} onClick={onGenerateBrief}>
            <FileText size={17} aria-hidden="true" />
            {briefing ? 'Drafting market brief…' : (marketBrief ? 'Re-generate brief' : 'Generate market brief')}
          </button>
        </div>
      </div>
    </section>
  )
}

const outlookTone = {
  Favourable: 'status-success',
  Competitive: 'status-neutral',
  'Hard to fill': 'status-warning',
}

const confidenceTone = {
  High: 'tier-clear',
  Medium: 'tier-possible',
  Low: 'tier-unrelated',
}

function MarketBriefCard({ marketBrief }) {
  const brief = marketBrief.brief || marketBrief
  const markdown = marketBrief.markdown || ''
  const outlook = brief.hiring_outlook || {}
  const recs = brief.recommendations || {}
  const notes = brief.run_notes || {}
  const insights = brief.insights || []

  return (
    <section className="plan-card brief-card" aria-labelledby="brief-heading">
      <div className="retrieval-header">
        <div>
          <h2 className="plan-title" id="brief-heading" tabIndex={-1}>
            <FileText size={22} aria-hidden="true" /> Talent market brief
          </h2>
          <p className="plan-lead">{brief.role} · {brief.location}</p>
        </div>
        {outlook.rating && (
          <span className={`status-pill ${outlookTone[outlook.rating] || 'status-neutral'}`}>
            {outlook.rating}
          </span>
        )}
      </div>

      {outlook.reason && (
        <p className={`retrieval-banner ${outlook.rating === 'Favourable' ? 'banner-success' : outlook.rating === 'Hard to fill' ? 'banner-warning' : ''}`}>
          <strong>Hiring outlook — {outlook.rating}:</strong> {outlook.reason}
        </p>
      )}

      <div className="analysis-section">
        <h3>Executive summary</h3>
        <p className="brief-summary">{brief.summary}</p>
      </div>

      <div className="analysis-section">
        <div className="analysis-section-head">
          <h3>Evidence-backed insights</h3>
          <span>{insights.length} findings</span>
        </div>
        <ul className="brief-insights">
          {insights.map((item, index) => (
            <li key={`${item.title}-${index}`} className="brief-insight-item">
              <div className="brief-insight-head">
                <strong>{item.title}</strong>
                <div className="brief-insight-tags">
                  <span className="meta-tag">{item.supporting_postings} {item.supporting_postings === 1 ? 'posting' : 'postings'}</span>
                  <span className={`tier-badge ${confidenceTone[item.confidence] || 'tier-possible'}`}>
                    {item.confidence} confidence
                  </span>
                </div>
              </div>
              <p className="brief-insight-finding">{item.finding}</p>
              {item.caveat && <p className="brief-insight-caveat">Caveat: {item.caveat}</p>}
              {item.evidence_refs?.length > 0 && (
                <p className="brief-insight-refs">
                  Refs: {item.evidence_refs.join(', ')}
                  {item.supporting_posting_ids?.length > 0 ? ` · ${item.supporting_posting_ids.length} traced ad IDs` : ''}
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="analysis-section">
        <h3>Recommendations</h3>
        <dl className="brief-recs">
          <div className="brief-rec-row">
            <dt>Suggested job title</dt>
            <dd>{recs.suggested_title}</dd>
          </div>
          <div className="brief-rec-row">
            <dt>Recommended salary band</dt>
            <dd>{recs.salary_band}</dd>
          </div>
          <div className="brief-rec-row">
            <dt>Top skills to lead with</dt>
            <dd>
              {recs.top_skills?.length ? (
                <div className="brief-skill-chips">
                  {recs.top_skills.map(skill => <span key={skill} className="meta-tag">{skill}</span>)}
                </div>
              ) : 'None verified'}
            </dd>
          </div>
          <div className="brief-rec-row">
            <dt>Rationale</dt>
            <dd>{recs.rationale}</dd>
          </div>
        </dl>
      </div>

      <div className="analysis-section">
        <h3>Run notes</h3>
        <p className="brief-run-meta">
          Analyzed {notes.postings_analyzed ?? 0} postings ({notes.clear_postings ?? 0} high confidence, {notes.possible_postings ?? 0} medium confidence, {notes.excluded_postings ?? 0} low/unrelated excluded)
          {notes.geography ? ` · ${notes.geography}` : ''}
          {notes.date_window_days ? `, past ${notes.date_window_days} days` : ''}
          {notes.stop_reason ? ` · stop: ${notes.stop_reason}` : ''}.
        </p>
        {notes.clarifications?.length > 0 && (
          <ul className="notes-list mt-2">
            {notes.clarifications.map((item, index) => (
              <li key={index}><em>{item.field}:</em> {item.question} → <strong>{item.answer}</strong></li>
            ))}
          </ul>
        )}
        {notes.assumptions?.length > 0 && (
          <ul className="notes-list mt-2">
            {notes.assumptions.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        )}
      </div>

      <div className="retrieval-toolbar">
        {markdown ? (
          <details className="records-drawer">
            <summary>Preview Markdown brief</summary>
            <pre className="markdown-preview">{markdown}</pre>
          </details>
        ) : <span />}
        <div className="retrieval-toolbar-actions">
          <button type="button" className="button button-secondary"
            onClick={() => downloadJson(brief, 'talent-scout-market-brief.json')}>
            <ArrowDownToLine size={17} aria-hidden="true" />Download JSON
          </button>
          {markdown && (
            <button type="button" className="button button-primary"
              onClick={() => downloadText(markdown, 'talent-scout-market-brief.md', 'text/markdown')}>
              <ArrowDownToLine size={17} aria-hidden="true" />Download Markdown
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

export default function App() {
  const [run, setRun] = useState(null)
  const [meta, setMeta] = useState({ broad_roles: defaultBroadRoles, locations: defaultLocations, preferences: {} })
  const [intakeStep, setIntakeStep] = useState('role')
  const [roleInput, setRoleInput] = useState('')
  const [chosenRole, setChosenRole] = useState('')
  const [locationInput, setLocationInput] = useState('')
  const [value, setValue] = useState('')
  const [pendingMessage, setPendingMessage] = useState('')
  const [working, setWorking] = useState(false)
  const [activeSearch, setActiveSearch] = useState(null)
  const [searchProgress, setSearchProgress] = useState(null)
  const [stopPending, setStopPending] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [briefing, setBriefing] = useState(false)
  const [selectedPostings, setSelectedPostings] = useState([])
  const [savedRuns, setSavedRuns] = useState([])
  const [savedPlans, setSavedPlans] = useState([])
  const [plansOpen, setPlansOpen] = useState(false)
  const [savingPlan, setSavingPlan] = useState(false)
  const [savedPlanSig, setSavedPlanSig] = useState('')
  const [restoring, setRestoring] = useState(() => !!sessionStorage.getItem(runKey))
  const [error, setError] = useState('')
  const field = useRef(null)
  const thread = useRef(null)
  const profileToggle = useRef(null)
  const fetching = activeSearch?.kind === 'fetch'
  const searchingSimilar = activeSearch?.kind === 'similar-search'
  const busy = working || fetching || searchingSimilar || analyzing || briefing

  function refreshSavedRuns() {
    request('/api/runs').then(data => setSavedRuns(data.runs || [])).catch(() => {})
  }

  function refreshSavedPlans() {
    request('/api/plans').then(data => setSavedPlans(data.plans || [])).catch(() => {})
  }

  useEffect(() => {
    request('/api/meta').then(data => setMeta({
      broad_roles: data.broad_roles?.length ? data.broad_roles : defaultBroadRoles,
      locations: data.locations?.length ? data.locations : defaultLocations,
      preferences: data.preferences || {},
    })).catch(() => {})
    refreshSavedRuns()
    refreshSavedPlans()
    const savedId = sessionStorage.getItem(runKey)
    if (!savedId) return
    let active = true
    request(`/api/runs/${savedId}`).then(data => {
      if (!active) return
      setRun(data)
    }).catch(problem => {
      if (!active) return
      if (problem.status === 404) sessionStorage.removeItem(runKey)
      setError(problem.message)
    }).finally(() => { if (active) setRestoring(false) })
    return () => { active = false }
  }, [])

  const phase = run?.phase
  const followUpCount = run?.job_search?.follow_up_searches?.length || 0
  useEffect(() => {
    if (!run) return
    const readyHeading = run.market_brief
      ? 'brief-heading'
      : run.market_analysis
        ? 'analysis-heading'
        : followUpCount > 0
          ? `follow-up-heading-${followUpCount - 1}`
          : run.job_search ? 'retrieval-heading' : 'approved-heading'
    const heading = document.getElementById(
      phase === 'review' ? 'review-heading'
        : phase === 'optional_details' ? 'optional-heading'
          : phase === 'ready' ? readyHeading
            : 'active-question'
    )
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    if (heading && phase !== 'clarification') {
      heading.focus({ preventScroll: true })
      heading.scrollIntoView({ behavior, block: 'nearest' })
    } else {
      thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior })
      if (phase === 'clarification') field.current?.focus({ preventScroll: true })
    }
  }, [run?.id, run?.turn, phase, run?.job_search, followUpCount, run?.market_analysis, run?.market_brief])

  useEffect(() => {
    if (busy || error) {
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior })
    }
  }, [busy, error])

  useEffect(() => {
    if (!activeSearch) return
    let active = true
    let timer
    async function poll() {
      try {
        const progress = await request(activeSearch.progressPath)
        if (active) setSearchProgress(progress)
      } catch {
        // The search POST can still be starting or finishing.
      }
      if (active) timer = setTimeout(poll, 750)
    }
    poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [activeSearch])

  function reset(text = '') {
    sessionStorage.removeItem(runKey)
    setRun(null)
    setError('')
    setValue(text)
    setIntakeStep('role')
    setRoleInput('')
    setChosenRole('')
    setLocationInput('')
    setSelectedPostings([])
    if (profileToggle.current) profileToggle.current.open = false
    thread.current?.scrollTo({ top: 0, behavior: 'instant' })
    requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
  }

  async function send(data) {
    if (busy) return
    setWorking(true)
    setError('')
    setPendingMessage(data.message || '')
    if (data.message) setValue('')
    try {
      const result = run
        ? await request(`/api/runs/${run.id}/continue`, { ...data, turn: run.turn })
        : await request('/api/runs', data)
      sessionStorage.setItem(runKey, result.id)
      setRun(result)
      if (result.phase === 'ready') refreshSavedRuns()
    } catch (problem) {
      let restored = false
      if (run && [409, 502, 503].includes(problem.status)) {
        try {
          const latest = await request(`/api/runs/${run.id}`)
          setRun(latest)
          restored = latest.turn !== run.turn
          if (problem.status === 409) return
        } catch (reloadError) {
          problem = reloadError
        }
      }
      if (problem.status === 404) {
        reset(run?.request || '')
      } else if (data.message && !restored) {
        setValue(data.message)
      }
      setError(problem instanceof TypeError ? 'Could not reach the server. Check that Uvicorn is running.' : problem.message)
    } finally {
      setWorking(false)
      setPendingMessage('')
    }
  }

  async function reopenReview() {
    if (busy || !run) return
    setWorking(true)
    setError('')
    try {
      const result = await request(`/api/runs/${run.id}/reopen-review`, {})
      setRun(result)
    } catch (problem) {
      if (problem.status === 404) reset(run?.request || '')
      setError(problem instanceof TypeError ? 'Could not reach the server. Check that Uvicorn is running.' : problem.message)
    } finally {
      setWorking(false)
    }
  }

  async function fetchJobs(data = {}) {
    await runSearch('fetch', data)
  }

  async function searchSimilarJobs(data) {
    await runSearch('similar-search', data)
  }

  async function runSearch(kind, data) {
    if (busy || !run) return
    const searchId = crypto.randomUUID()
    const base = `/api/runs/${run.id}`
    setActiveSearch({ kind, progressPath: `${base}/searches/${searchId}` })
    setSearchProgress(null)
    setStopPending(false)
    setError('')
    if (kind === 'fetch') setSelectedPostings([])
    try {
      const result = await request(`${base}/${kind}`, { ...data, search_id: searchId })
      setRun(result)
      setSelectedPostings([])
      refreshSavedRuns()
    } catch (problem) {
      if (problem.status === 404) reset(run?.request || '')
      setError(problem instanceof TypeError ? 'Could not reach the server. Check that Uvicorn is running.' : problem.message)
    } finally {
      setActiveSearch(null)
    }
  }

  async function stopActiveSearch() {
    if (!activeSearch || stopPending) return
    setStopPending(true)
    try {
      await request(`${activeSearch.progressPath}/stop`, {})
    } catch (problem) {
      if (problem.status !== 404) {
        setStopPending(false)
        setError('Could not send the stop request. Try again.')
      }
    }
  }

  async function analyzeMarket() {
    if (busy || !run) return
    setAnalyzing(true)
    setError('')
    try {
      const result = await request(`/api/runs/${run.id}/analyze`, {})
      setRun(result)
      refreshSavedRuns()
    } catch (problem) {
      if (problem.status === 404) reset(run?.request || '')
      setError(problem instanceof TypeError ? 'Could not reach the server. Check that Uvicorn is running.' : problem.message)
    } finally {
      setAnalyzing(false)
    }
  }

  async function generateBrief() {
    if (busy || !run) return
    setBriefing(true)
    setError('')
    try {
      const result = await request(`/api/runs/${run.id}/brief`, {})
      setRun(result)
      refreshSavedRuns()
    } catch (problem) {
      if (problem.status === 404) reset(run?.request || '')
      setError(problem instanceof TypeError ? 'Could not reach the server. Check that Uvicorn is running.' : problem.message)
    } finally {
      setBriefing(false)
    }
  }

  async function openSavedRun(runId) {
    if (busy || runId === run?.id) return
    setWorking(true)
    setError('')
    setSelectedPostings([])
    try {
      const result = await request(`/api/runs/${runId}`)
      sessionStorage.setItem(runKey, result.id)
      setRun(result)
      if (profileToggle.current) profileToggle.current.open = false
    } catch (problem) {
      setError(problem instanceof TypeError ? 'Could not reach the server. Check that Uvicorn is running.' : problem.message)
      refreshSavedRuns()
    } finally {
      setWorking(false)
    }
  }

  async function deleteSavedRun(runId) {
    if (busy) return
    setWorking(true)
    setError('')
    try {
      const result = await request(`/api/runs/${runId}`, undefined, 'DELETE')
      setSavedRuns(result.runs || [])
      if (runId === run?.id) {
        reset()
      }
    } catch (problem) {
      setError(problem instanceof TypeError ? 'Could not reach the server. Check that Uvicorn is running.' : problem.message)
      refreshSavedRuns()
    } finally {
      setWorking(false)
    }
  }

  async function savePlanToSidebar(plan) {
    if (busy || savingPlan || !plan) return
    setSavingPlan(true)
    setError('')
    try {
      const result = await request('/api/plans', { plan })
      setSavedPlans(result.plans || [])
      setPlansOpen(true)
      setSavedPlanSig(JSON.stringify(plan))
    } catch (problem) {
      setError(problem instanceof TypeError ? 'Could not reach the server. Check that Uvicorn is running.' : problem.message)
    } finally {
      setSavingPlan(false)
    }
  }

  async function openSavedPlan(item) {
    if (busy || !item?.plan) return
    setWorking(true)
    setError('')
    try {
      const result = await request('/api/runs/import-plan', { plan: item.plan })
      sessionStorage.setItem(runKey, result.id)
      setRun(result)
      setSelectedPostings([])
      setSavedPlanSig(JSON.stringify(result.plan))
      refreshSavedRuns()
      if (profileToggle.current) profileToggle.current.open = false
    } catch (problem) {
      setError(problem instanceof TypeError ? 'Could not reach the server. Check that Uvicorn is running.' : problem.message)
    } finally {
      setWorking(false)
    }
  }

  function toggleSelectPosting(posting) {
    setSelectedPostings(current => (
      current.some(item => item.id === posting.id)
        ? current.filter(item => item.id !== posting.id)
        : [...current, { id: posting.id, title: posting.title, employer: posting.employer }]
    ))
  }

  const terminal = {
    incomplete: ['I still need one detail.', `Add ${blockingLabels[run?.blocking_field] || 'more detail'} to your request and try again.`],
    failed: ['I couldn’t finish the plan.', run?.error || 'Revise your request or try again.'],
    cancelled: ['Search plan cancelled.', 'You can revise the request and build a new plan.'],
  }
  const composerOpen = !restoring && phase === 'clarification'
  const showAttachmentDock = !restoring && phase === 'ready' && selectedPostings.length > 0
  const selectedIds = new Set(selectedPostings.map(item => item.id))
  const newConversation = () => reset()
  const sidebarProfile = run?.profile || (chosenRole ? {
    requested_title: chosenRole,
    ...(locationInput.trim() ? { search_geography: locationInput.trim() } : {}),
  } : undefined)
  const followUps = run?.job_search?.follow_up_searches || []

  return (
    <>
      <a className="skip-link" href="#content">Skip to conversation</a>
      <div className="chat-shell">
        <aside className="sidebar" aria-label="Workspace">
          <Brand />
          <div className="sidebar-actions">
            <button type="button" className="new-chat" disabled={busy || restoring} onClick={newConversation}>
              <Plus size={18} aria-hidden="true" /> New chat
            </button>
          </div>
          <section className="sidebar-profile" aria-labelledby="details-heading">
            <h2 id="details-heading"><ListChecks size={17} strokeWidth={1.7} aria-hidden="true" /> Hiring details</h2>
            <CapturedDetails profile={sidebarProfile} plan={run?.plan} />
          </section>
          <SavedPlansSection
            plans={savedPlans}
            open={plansOpen}
            onToggle={() => setPlansOpen(current => !current)}
            onSelect={openSavedPlan}
            disabled={busy || restoring}
          />
          {savedRuns.length > 0 && (
            <section className="sidebar-profile" aria-labelledby="saved-runs-heading">
              <h2 id="saved-runs-heading"><History size={17} strokeWidth={1.7} aria-hidden="true" /> Saved runs</h2>
              <SavedRunsList runs={savedRuns} activeId={run?.id} disabled={busy || restoring} onSelect={openSavedRun} onDelete={deleteSavedRun} />
            </section>
          )}
        </aside>
        <main className="chat-main" id="content" tabIndex={-1}>
          <header className="chat-header">
            <div className="mobile-brand"><Brand /></div>
            <p className="conversation-title">{run?.plan?.primary_title || run?.profile?.requested_title || chosenRole || (run ? 'Hiring conversation' : 'New conversation')}</p>
            <div className="mobile-actions">
              <details className="mobile-profile" ref={profileToggle}>
                <summary aria-label="Hiring details" title="Hiring details"><ListChecks size={19} aria-hidden="true" /></summary>
                <div className="mobile-profile-panel">
                  <h2>Hiring details</h2>
                  <CapturedDetails profile={sidebarProfile} plan={run?.plan} />
                  <SavedPlansSection
                    plans={savedPlans}
                    open={plansOpen}
                    onToggle={() => setPlansOpen(current => !current)}
                    onSelect={openSavedPlan}
                    disabled={busy || restoring}
                  />
                  {savedRuns.length > 0 && <>
                    <h2 className="mt-4">Saved runs</h2>
                    <SavedRunsList runs={savedRuns} activeId={run?.id} disabled={busy || restoring} onSelect={openSavedRun} onDelete={deleteSavedRun} />
                  </>}
                </div>
              </details>
              <button type="button" className="mobile-new" aria-label="New chat" title="New chat"
                disabled={busy || restoring} onClick={newConversation}><Plus size={21} aria-hidden="true" /></button>
            </div>
          </header>

          <div className="thread-window" ref={thread} role="region" aria-label="Conversation messages" tabIndex={0}>
            <div className="thread">
              {restoring ? <p className="waiting" role="status">Restoring your conversation…</p> : (
                <div className="message-list" role="log" aria-label="Conversation">
                  <Message>
                    {!run && !pendingMessage ? <h1 className="welcome-title">Who are you hiring for?</h1>
                      : <p>Who are you hiring for?</p>}
                    {!run && !pendingMessage && intakeStep === 'role' && (
                      <>
                        <p className="welcome-copy">Pick a broad role below or type a specific title to begin.</p>
                        <RolePickerCard
                          broadRoles={meta.broad_roles}
                          roleInput={roleInput}
                          onChange={setRoleInput}
                          onContinue={role => { setChosenRole(role); setIntakeStep('location') }}
                          busy={busy}
                        />
                      </>
                    )}
                  </Message>

                  {!run && !pendingMessage && intakeStep === 'location' && (
                    <>
                      <Message user><p>{chosenRole}</p></Message>
                      <Message arriving>
                        <p className="question-text mb-3">Where should we search for {chosenRole}?</p>
                        <LocationPickerCard
                          locations={meta.locations}
                          value={locationInput}
                          onChange={setLocationInput}
                          onBack={() => { setRoleInput(chosenRole); setIntakeStep('role') }}
                          onSubmit={place => send({ message: `${chosenRole} in ${place}` })}
                          busy={busy}
                        />
                      </Message>
                    </>
                  )}

                  {run && <Message user><p>{run.request}</p></Message>}
                  {run?.clarifications.map(({ question, answer }, index) => (
                    <ConversationTurn key={index} question={question} answer={answer} />
                  ))}
                  {phase === 'clarification' && <Message arriving={!pendingMessage} key={run.turn}>
                    <h2 id="active-question" className="question-text">{run.question}</h2>
                  </Message>}
                  {phase === 'optional_details' && (
                    <Message arriving key={run.turn}>
                      <OptionalDetailsCard
                        profile={run.profile}
                        remembered={run.remembered_preferences || meta.preferences}
                        busy={busy}
                        onContinue={send}
                      />
                    </Message>
                  )}
                  {pendingMessage && <Message user><p>{pendingMessage}</p></Message>}
                  {phase !== 'ready' && busy && <p className="waiting" role="status"><span aria-hidden="true" />{phase === 'review' ? 'Saving your plan…' : 'Scout is working…'}</p>}
                  {phase !== 'ready' && (error || (phase === 'review' && run.error)) && <p className="inline-error" role="alert">
                    <CircleAlert size={18} aria-hidden="true" />{error || run.error}
                  </p>}
                  {phase === 'review' && <Message arriving id="draft-message"><Review key={run.turn || run.id} plan={run.plan} profile={run.profile} busy={busy} onContinue={send} /></Message>}
                  {phase === 'ready' && <>
                    <Message><p>I prepared a search plan for this hire.</p></Message>
                    <Message user><p>Approved the search plan.</p></Message>
                    <Message arriving>
                      <Approved plan={run.plan} busy={busy} fetching={fetching}
                        savingPlan={savingPlan}
                        planSaved={Boolean(run.plan) && savedPlanSig === JSON.stringify(run.plan)}
                        jobSearch={run.job_search}
                        onFetch={fetchJobs} onReopenReview={reopenReview} onSavePlan={savePlanToSidebar} />
                    </Message>
                    {run.job_search && <>
                      <Message user>
                        <p>
                          Fetch job postings (target: {run.plan.target_postings} high-confidence ads
                          {run.job_search.geography && run.job_search.geography !== run.plan.scope.geography
                            ? `, location: ${run.job_search.geography}` : ''}).
                        </p>
                      </Message>
                      <Message arriving>
                        <JobSearchResults
                          plan={run.plan}
                          jobSearch={run.job_search}
                          busy={busy}
                          fetching={fetching}
                          analyzing={analyzing}
                          marketAnalysis={run.market_analysis}
                          selectedIds={selectedIds}
                          onToggleSelect={toggleSelectPosting}
                          onFetch={fetchJobs}
                          onAnalyze={analyzeMarket}
                        />
                      </Message>
                    </>}
                    {followUps.map((item, idx) => (
                      <div key={item.id || idx} className="follow-up-turns">
                        <Message user>
                          <div className="attached-user-msg">
                            <div className="attachment-strip">
                              {item.selected_postings.map(p => (
                                <span key={p.id} className="attachment-chip is-readonly">
                                  <Paperclip size={12} aria-hidden="true" />
                                  <span>{p.title}{p.employer ? ` · ${p.employer}` : ''}</span>
                                </span>
                              ))}
                            </div>
                            <p>
                              Find {item.target_postings} similar high-confidence jobs
                              {item.note ? `: ${item.note}` : '.'}
                            </p>
                          </div>
                        </Message>
                        <Message arriving>
                          <JobSearchResults
                            plan={{
                              ...run.plan,
                              primary_title: item.refined_title,
                              target_postings: item.target_postings || run.plan.target_postings,
                              ...(item.plan || {}),
                            }}
                            jobSearch={item}
                            busy={busy}
                            fetching={fetching}
                            analyzing={analyzing}
                            marketAnalysis={run.market_analysis}
                            selectedIds={selectedIds}
                            onToggleSelect={toggleSelectPosting}
                            onFetch={fetchJobs}
                            onAnalyze={analyzeMarket}
                            headingId={`follow-up-heading-${idx}`}
                            headingTitle={`Similar jobs: ${item.refined_title}`}
                            hideAmbLocationForm
                          />
                        </Message>
                      </div>
                    ))}
                    {run.market_analysis && <>
                      <Message user><p>Analyze the collected job postings across demand, pay, and skills.</p></Message>
                      <Message arriving>
                        <MarketAnalysisResults runId={run.id} analysis={run.market_analysis} busy={busy} briefing={briefing}
                          marketBrief={run.market_brief} onGenerateBrief={generateBrief} />
                      </Message>
                    </>}
                    {run.market_brief && <>
                      <Message user><p>Generate the structured talent market brief.</p></Message>
                      <Message arriving><MarketBriefCard marketBrief={run.market_brief} /></Message>
                    </>}
                    {activeSearch && (
                      <Message arriving>
                        <SearchProgressCard
                          progress={searchProgress} similar={searchingSimilar}
                          stopPending={stopPending} onStop={stopActiveSearch}
                        />
                      </Message>
                    )}
                    {busy && !activeSearch && (
                      <p className="waiting" role="status">
                        <span aria-hidden="true" />
                        {briefing ? 'Drafting and validating the market brief…'
                          : analyzing ? 'Analyzing postings across demand, pay, and skills…'
                            : 'Scout is working…'}
                      </p>
                    )}
                    {error && <p className="inline-error" role="alert"><CircleAlert size={18} aria-hidden="true" />{error}</p>}
                  </>}
                  {terminal[phase] && <Message arriving>
                    <h2 className="question-text">{terminal[phase][0]}</h2>
                    <p>{terminal[phase][1]}</p>
                    <button type="button" className="button button-primary mt-3" onClick={() => reset(
                      [run.request, ...run.clarifications.map(item => item.answer)].join('\n')
                    )}>Revise request <ArrowRight size={17} aria-hidden="true" /></button>
                  </Message>}
                  {phase === 'retry' && <Message arriving>
                    <h2 className="question-text">Continue your request</h2>
                    <p>Your answers are saved. Retry when the server is available.</p>
                    <button type="button" className="button button-primary mt-3" disabled={busy}
                      onClick={() => send({ action: 'retry' })}>Retry this step <ArrowRight size={17} aria-hidden="true" /></button>
                  </Message>}
                </div>
              )}
            </div>
          </div>

          {composerOpen && <div className="composer-dock">
            <Composer value={value} onChange={setValue} busy={busy} field={field} hasQuestion={phase === 'clarification'}
              onSend={message => send({ action: 'answer', message })} />
          </div>}
          {showAttachmentDock && (
            <SimilarSearchDock
              selected={selectedPostings}
              defaultTarget={Math.max(5, Math.min(15, Math.round((run?.plan?.target_postings || 30) / 2)))}
              busy={busy}
              searchingSimilar={searchingSimilar}
              onRemove={id => setSelectedPostings(cur => cur.filter(item => item.id !== id))}
              onClear={() => setSelectedPostings([])}
              onSubmit={searchSimilarJobs}
            />
          )}
        </main>
      </div>
    </>
  )
}

function ConversationTurn({ question, answer }) {
  return <>
    <Message><p>{question}</p></Message>
    <Message user><p>{answer}</p></Message>
  </>
}
