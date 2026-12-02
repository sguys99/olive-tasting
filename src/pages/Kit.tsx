import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { BottomTab } from '../components/BottomTab.tsx'
import { LineButton, PrimaryButton, RecordLink, TextLink } from '../components/Buttons.tsx'
import { ConsentCheck, PhoneField, TextField } from '../components/Fields.tsx'
import { ActionBar, PageFrame } from '../components/PageFrame.tsx'
import { ProgressCount, SymbolRail } from '../components/Progress.tsx'
import { SaveStatusView } from '../components/SaveStatus.tsx'
import { EmptyState, InlineError, LoadingState } from '../components/States.tsx'
import { ToastMessage } from '../components/Toast.tsx'
import { showToast } from '../components/toast.ts'
import { DetailTopBar, TastingTopBar } from '../components/TopBars.tsx'
import { buildShopUrl, getEvent, getProducts, tasting } from '../content/index.ts'
import { eventPath } from '../lib/paths.ts'

/*
 * 공용 컴포넌트 확인 페이지 (개발 서버 전용, decisions.md 12/1)
 * router.tsx가 import.meta.env.DEV일 때만 등록하므로 배포 번들에는 들어가지 않는다
 * 여기의 예시 문구는 확인용이다. 실제 화면 문구는 src/content/에 둔다
 */

const EVENT_ID = '20261208-picb'

export function Kit() {
  const event = getEvent(EVENT_ID)
  const products = getProducts(EVENT_ID) ?? []
  const [current, setCurrent] = useState(products[1]?.id ?? '')
  // #/kit?bar=action: 하단 탭 대신 시작 버튼 바를 붙여 토스트 위치를 확인한다
  const withActionBar = useSearchParams()[0].get('bar') === 'action'
  const recorded = new Set(products.slice(0, 2).map((p) => p.id))
  const currentProduct = products.find((p) => p.id === current) ?? products[0]
  const group = currentProduct?.group ?? 'oil'

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('010-0000')
  const [badName, setBadName] = useState('')
  const [privacy, setPrivacy] = useState(true)
  const [sms, setSms] = useState(false)

  const trofico = products[0]
  const shopUrl = trofico ? buildShopUrl(trofico.shop.idx, event?.utmCampaign ?? '') : '#'

  return (
    <PageFrame
      topBar={
        <TastingTopBar
          groupLabel={tasting.groupLabelsEn[group]}
          status={<SaveStatusView state="saved" />}
          rail={<SymbolRail products={products} recorded={recorded} currentId={current} onSelect={setCurrent} />}
          progress={<ProgressCount done={recorded.size} total={products.length} />}
        />
      }
      bottom={
        withActionBar ? (
          <ActionBar>
            <PrimaryButton onClick={() => showToast('입력하지 않은 항목이 있습니다')}>시음 노트 시작하기</PrimaryButton>
          </ActionBar>
        ) : (
          <BottomTab eventId={EVENT_ID} current="tasting" resultsUnlocked={{ oil: false, balsamic: false }} />
        )
      }
      bottomSpace={withActionBar ? 'bar' : 'tab'}
    >
      <h1 className="pt-8 text-title text-ink">공용 컴포넌트</h1>
      <p className="mt-2 max-w-lede text-body-sm text-muted">개발 서버 전용. 배포 번들에 들어가지 않습니다.</p>

      <Section title="상단 바, 상세">
        <Contained>
          <DetailTopBar
            closeTo={eventPath(EVENT_ID, 'tasting')}
            groupLabel={tasting.groupLabelsEn.balsamic}
            index={4}
            total={6}
          />
        </Contained>
      </Section>

      <Section title="저장 상태">
        <ul className="grid gap-3">
          {(['saved', 'saving', 'offline', 'error'] as const).map((s) => (
            <li key={s} className="flex min-h-touch items-center justify-between border-b border-line">
              <SaveStatusView state={s} />
              <span lang="en" className="font-en text-caption text-dim wdth-en">
                {s}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="기호 레일과 진행률">
        <div className="flex h-bar-2 items-center justify-between">
          <SymbolRail
            products={products}
            recorded={new Set(products.slice(0, 4).map((p) => p.id))}
            currentId={products[3]?.id ?? ''}
            onSelect={() => undefined}
          />
          <ProgressCount done={4} total={6} />
        </div>
        <Note>위: 현재 ④(A), 기록 4병. 상단 바 레일은 눌러서 현재를 바꿀 수 있습니다.</Note>
      </Section>

      <Section title="버튼과 링크">
        <div className="grid gap-4">
          <PrimaryButton>시음 노트 시작하기</PrimaryButton>
          <LineButton href={shopUrl}>바나플레이스에서 구매하기</LineButton>
        </div>
        <div className="mt-4 flex items-center justify-between">
          <TextLink to={eventPath(EVENT_ID, 'tasting')}>제품 보기</TextLink>
          <RecordLink onClick={() => showToast('기록 고치기를 눌렀습니다')}>기록 고치기</RecordLink>
        </div>
      </Section>

      <Section title="입장 폼">
        <div className="grid gap-4">
          <TextField label="이름" value={name} onValueChange={setName} autoComplete="name" placeholder="홍길동" />
          <PhoneField
            label="휴대폰 번호"
            value={phone}
            onValueChange={setPhone}
            helper="다른 기기에서 내 기록을 다시 불러올 때만 씁니다."
          />
          <TextField
            label="이름"
            value={badName}
            onValueChange={setBadName}
            error="이름을 적어 주세요"
            autoComplete="off"
          />
        </div>
        <div className="mt-6 border-t border-line">
          <ConsentCheck
            label="개인정보 수집, 이용 동의"
            required
            checked={privacy}
            onCheckedChange={setPrivacy}
            helper="기록 저장과 복원에 씁니다"
          />
          <ConsentCheck
            label="문자 수신 동의"
            required={false}
            checked={sms}
            onCheckedChange={setSms}
            helper="레시피, 다음 회차 시음회 안내"
          />
          <ConsentCheck
            label="개인정보 수집, 이용 동의"
            required
            checked={false}
            onCheckedChange={() => undefined}
            helper="기록 저장과 복원에 씁니다"
            error="시작하려면 동의가 필요합니다"
          />
        </div>
      </Section>

      <Section title="토스트">
        <ToastMessage message="향미는 3개까지 고를 수 있습니다" />
        <div className="mt-2">
          <TextLink onClick={() => showToast('향미는 3개까지 고를 수 있습니다')}>토스트 띄우기</TextLink>
        </div>
        <Note>아래 하단 탭의 결과(잠김)를 눌러도 뜹니다.</Note>
        <div className="mt-2">
          <TextLink to={withActionBar ? '/kit' : '/kit?bar=action'}>
            {withActionBar ? '하단 탭으로 보기' : '시작 버튼 바로 보기'}
          </TextLink>
        </div>
      </Section>

      <Section title="로딩, 빈 상태, 오류">
        <div className="grid gap-6">
          <LoadingState />
          <EmptyState
            message="아직 기록 전입니다"
            action={<RecordLink to={eventPath(EVENT_ID, 'tasting')}>이 병 기록하기</RecordLink>}
          />
          <EmptyState message="향미와 메모는 아직 없습니다" />
          <InlineError>번호 11자리를 확인해 주세요</InlineError>
        </div>
      </Section>

      <Section title="하단 탭, 결과 열림">
        <Contained>
          <BottomTab eventId={EVENT_ID} current="results" resultsUnlocked={{ oil: true, balsamic: false }} />
        </Contained>
      </Section>

      <Section title="시작 버튼 바">
        <Contained fixedBar>
          <ActionBar>
            <PrimaryButton>시음 노트 시작하기</PrimaryButton>
          </ActionBar>
        </Contained>
      </Section>
    </PageFrame>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 border-t border-line pt-5">
      <h2 className="mb-4 text-body-sm font-medium text-muted">{title}</h2>
      {children}
    </section>
  )
}

function Note({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-caption text-dim">{children}</p>
}

/**
 * 고정, sticky 컴포넌트를 제자리에 보여 주는 틀. transform이 있는 조상은 fixed의 기준이 된다
 * 좌우 gutter를 상쇄해 실제 화면 폭으로 보여 준다
 */
function Contained({ children, fixedBar = false }: { children: ReactNode; fixedBar?: boolean }) {
  return (
    <div className="relative -mx-gutter min-h-tab-h transform-gpu border-y border-line">
      {children}
      {/* 시작 버튼 바(위 12px + 56px + 아래 16px)는 흐름에서 빠지므로 같은 높이의 자리를 둔다 */}
      {fixedBar ? <div aria-hidden="true" className="h-touch-lg box-content pt-3 pb-4" /> : null}
    </div>
  )
}
