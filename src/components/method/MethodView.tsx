'use client';

import { useRef } from 'react';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { Unknown } from '@/components/atoms/Unknown';
import { Rise } from '@/components/motion/Rise';
import { RuleDraw } from '@/components/motion/RuleDraw';
import { BondMoment } from '@/components/method/BondMoment';
import { useMethodMotion } from '@/components/method/useMethodMotion';
import {
  CAROUSEL_LABEL,
  METHOD_ABSENCES,
  METHOD_ECONOMICS,
  METHOD_EYEBROW,
  METHOD_LEDE,
  METHOD_STEPS,
  METHOD_TITLE,
} from '@/lib/method';
import './method.css';

function jumpTo(id: string) {
  const step = document.getElementById(id);
  if (!step) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  step.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  step.querySelector('h2')?.focus({ preventScroll: true });
}

function Frame({
  src,
  width,
  height,
  alt,
  eager = false,
}: {
  src: string;
  width: number;
  height: number;
  alt: string;
  eager?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
    />
  );
}

export function MethodView() {
  const rootRef = useRef<HTMLDivElement>(null);
  useMethodMotion(rootRef);

  return (
    <div className="cg-method" ref={rootRef}>
      <section className="intro" aria-labelledby="intro-title">
        <div className="wrap intro-grid">
          <div className="intro-copy">
            <Rise>
              <Eyebrow>{METHOD_EYEBROW}</Eyebrow>
            </Rise>
            <Rise delay={0.08}>
              <h1 id="intro-title" className="display">{METHOD_TITLE}</h1>
            </Rise>
            <Rise delay={0.16}>
              <p className="lede">{METHOD_LEDE}</p>
            </Rise>
          </div>
          <Rise delay={0.24} className="index-card">
            <nav aria-label="Protocol steps">
              <ol className="index-list">
                {METHOD_STEPS.map((step) => (
                  <li key={step.n}>
                    <a href={`#step-${step.n}`} onClick={(event) => { event.preventDefault(); jumpTo(`step-${step.n}`); }}>
                      <span className="num">{step.n}</span>
                      <span className="t">{step.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </Rise>
        </div>
      </section>

      <div className="rail" id="rail">
        <div className="wrap rail-inner">
          <ol className="rail-list">
            {METHOD_STEPS.map((step) => (
              <li key={step.n}>
                <a href={`#step-${step.n}`} data-step={step.index} onClick={(event) => { event.preventDefault(); jumpTo(`step-${step.n}`); }}>
                  <span className="num">{step.n}</span>
                  <span className="t">{step.title}</span>
                </a>
              </li>
            ))}
          </ol>
          <p className="rail-compact" aria-live="polite">
            <span className="num" id="rail-num">01</span>
            <span className="t" id="rail-title">Input selection</span>
            <span className="of num">08</span>
          </p>
        </div>
        <div className="rail-progress" aria-hidden="true"><span /></div>
      </div>

      <section className="protocol" aria-label="The eight step protocol">
        <div className="wrap protocol-grid">
          <div className="steps-col">
            <div className="spine" aria-hidden="true"><span className="spine-fill" /></div>
            <ol className="steps">
              {METHOD_STEPS.map((step) => (
                <li className="step" id={`step-${step.n}`} data-step={step.index} key={step.n}>
                  <span className="node num" aria-hidden="true">{step.n}</span>
                  {step.plate ? (
                    <div className="step-media m-inline plate" role="img" aria-label={step.alt}>
                      <span className="plate-num" aria-hidden="true">{step.n}</span>
                    </div>
                  ) : (
                    <figure className="step-media m-inline">
                      {step.frame && step.width && step.height ? (
                        <Frame
                          src={step.frame}
                          width={step.width}
                          height={step.height}
                          alt={step.alt}
                          eager={step.index === 1}
                        />
                      ) : null}
                      {step.clip ? (
                        <video
                          className="car-video"
                          data-src={step.clip}
                          poster={step.frame}
                          muted
                          loop
                          playsInline
                          preload="none"
                          aria-hidden="true"
                          tabIndex={-1}
                        />
                      ) : null}
                      {step.index === 5 ? (
                        <>
                          <canvas className="scrub" id="scrub-inline" width={960} height={540} aria-hidden="true" />
                          <span className="scrub-meter" aria-hidden="true"><i /></span>
                        </>
                      ) : null}
                    </figure>
                  )}
                  <div className="step-copy">
                    <p className="step-kicker" aria-hidden="true"><span className="num">{step.n}</span></p>
                    <h2 tabIndex={-1}>{step.title}</h2>
                    <p className="body">{step.body}</p>
                    {step.unknown ? <Unknown label={step.unknown.label} caption={step.unknown.caption} /> : null}
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="car-foot">
            <Eyebrow tone="inverse" className="car-label">{CAROUSEL_LABEL}</Eyebrow>
            <p className="car-count num" id="car-count" aria-live="polite">
              <span id="car-num">01</span>
              <span className="car-sep">/</span>
              <span>08</span>
            </p>
          </div>

          <div className="stage-col" aria-hidden="true">
            <div className="stage">
              <div className="stage-frame">
                {METHOD_STEPS.map((step) => (
                  step.plate ? (
                    <div className="stage-media plate" data-step={step.index} key={step.n}>
                      <span className="plate-num">{step.n}</span>
                    </div>
                  ) : (
                    <figure
                      className={`stage-media${step.index === 1 ? ' is-shown' : ''}`}
                      data-step={step.index}
                      key={step.n}
                    >
                      {step.frame && step.width && step.height ? (
                        <Frame src={step.frame} width={step.width} height={step.height} alt="" eager={step.index === 1} />
                      ) : null}
                      {step.index === 5 ? (
                        <>
                          <canvas className="scrub" id="scrub-stage" width={960} height={540} aria-hidden="true" />
                          <span className="scrub-meter" aria-hidden="true"><i /></span>
                        </>
                      ) : null}
                    </figure>
                  )
                ))}
                <span className="stage-badge num">01</span>
              </div>
              <div className="filmstrip">
                {METHOD_STEPS.map((step) => (
                  <button
                    key={step.n}
                    type="button"
                    className={`thumb${step.plate ? ' plate-thumb' : ''}${step.index === 1 ? ' is-current' : ''}`}
                    data-step={step.index}
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => jumpTo(`step-${step.n}`)}
                  >
                    {step.frame && step.width && step.height ? (
                      <Frame src={step.frame} width={step.width} height={step.height} alt="" />
                    ) : null}
                    <i className="num">{step.n}</i>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <BondMoment />

      <section className="economics" aria-labelledby="econ-title">
        <div className="wrap">
          <Eyebrow id="econ-title">Input economics</Eyebrow>
          <div className="ledger">
            <Rise>
              <div className="ledger-row">
                <p className="ledger-label">Yield</p>
                <p className="ledger-value">UNKNOWN</p>
                <p className="ledger-cap">{METHOD_ECONOMICS.yieldCaption}</p>
              </div>
            </Rise>
            <Rise delay={0.08}>
              <blockquote className="ledger-note">
                <p>{METHOD_ECONOMICS.note}</p>
              </blockquote>
            </Rise>
          </div>
        </div>
      </section>

      <section className="absences" aria-labelledby="abs-title">
        <div className="wrap abs-grid">
          <div className="abs-head">
            <h2 id="abs-title">What we do not do.</h2>
            <p>These limits describe the CedarGrowth solventless line.</p>
          </div>
          <ul className="abs-list">
            {METHOD_ABSENCES.map((label, index) => (
              <li key={label}>
                <RuleDraw className="abs-rule" delay={index * 0.06} duration={0.72} />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
