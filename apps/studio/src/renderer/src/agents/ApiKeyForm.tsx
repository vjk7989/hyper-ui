import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { VStack } from '@astryxdesign/core/Layout';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import type { KeyKind, SaveKeyRequest, SaveKeyResult } from '@studio/events';
import { t } from '@studio/i18n';
import { engineName, kindLabel } from './engineLabels.js';

export interface ApiKeyFormProps {
  onSave: (request: SaveKeyRequest) => Promise<SaveKeyResult>;
}

const KINDS: readonly KeyKind[] = ['anthropic', 'anthropic-compatible', 'openai', 'openai-compatible', 'gemini'];
const ENGINES = ['opencode', 'pi'] as const;
type Engine = (typeof ENGINES)[number];

function isKind(value: string): value is KeyKind {
  return KINDS.some((kind) => kind === value);
}

function isEngine(value: string): value is Engine {
  return ENGINES.some((engine) => engine === value);
}

export function ApiKeyForm({ onSave }: ApiKeyFormProps): React.JSX.Element {
  const [kind, setKind] = useState<KeyKind>('anthropic');
  const [secret, setSecret] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [engine, setEngine] = useState<Engine>('opencode');
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<Extract<SaveKeyResult, { ok: false }>['reason'] | undefined>(undefined);

  const hasBaseUrl = kind === 'anthropic-compatible' || kind === 'openai-compatible';
  const isOpenAiCompatible = kind === 'openai-compatible';
  const isComplete = secret.trim() !== ''
    && (!hasBaseUrl || baseUrl.trim() !== '')
    && (!isOpenAiCompatible || model.trim() !== '');

  const save = (): void => {
    setIsSaving(true);
    setFailure(undefined);
    const request: SaveKeyRequest = {
      kind,
      secret: secret.trim(),
      ...(hasBaseUrl ? { baseUrl: baseUrl.trim() } : {}),
      ...(isOpenAiCompatible ? { model: model.trim(), engine } : {}),
    };
    void onSave(request)
      .then((result) => {
        if (result.ok) {
          setSecret('');
        } else {
          setFailure(result.reason);
        }
      })
      .finally(() => { setIsSaving(false); });
  };

  return (
    <VStack gap={3} hAlign="stretch" width="100%" data-testid="api-key-form">
      <Selector
        label={t('engines.kind.label')}
        size="sm"
        placement="below"
        options={KINDS.map((value) => ({ value, label: kindLabel(value) }))}
        value={kind}
        onChange={(next) => { if (isKind(next)) setKind(next); }}
        data-testid="api-key-kind"
      />
      {hasBaseUrl && (
        <TextInput label={t('engines.key.baseUrl')} placeholder="https://" size="sm" value={baseUrl} onChange={setBaseUrl} data-testid="api-key-base-url" />
      )}
      {isOpenAiCompatible && (
        <>
          <TextInput label={t('engines.key.model')} size="sm" value={model} onChange={setModel} data-testid="api-key-model" />
          <Selector
            label={t('engines.key.engine')}
            size="sm"
            placement="below"
            options={ENGINES.map((value) => ({ value, label: engineName(value) }))}
            value={engine}
            onChange={(next) => { if (isEngine(next)) setEngine(next); }}
            data-testid="api-key-engine"
          />
        </>
      )}
      <TextInput label={t('engines.key.secret')} type="password" size="sm" value={secret} onChange={setSecret} status={failure === undefined ? undefined : { type: 'error', message: failure === 'encryption-unavailable' ? t('engines.key.error.encryption') : t('engines.key.error.invalid') }} data-testid="api-key-secret" />
      {(kind === 'anthropic' || kind === 'anthropic-compatible') && (
        <Text type="supporting" color="secondary" data-testid="api-key-claude-replaces">{t('engines.key.claudeReplaces')}</Text>
      )}
      <Button variant="primary" label={t('engines.key.save')} isDisabled={!isComplete} isLoading={isSaving} onClick={save} data-testid="api-key-save" />
    </VStack>
  );
}
