import { Icon } from './Icon';
import { Modal } from './Modal';

export type NewSessionKind = 'regular' | 'story37';

interface NewSessionChooserProps {
  onChoose: (kind: NewSessionKind) => void;
  onClose: () => void;
}

/** 新建会话的选择器：常规会话 / STORY NO.37 固定剧本。 */
export function NewSessionChooser({ onChoose, onClose }: NewSessionChooserProps) {
  return (
    <Modal
      title="新建会话"
      subtitle="选择一种会话类型"
      onClose={onClose}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          取消
        </button>
      }
    >
      <div className="chooser-list">
        <button type="button" className="chooser-item" onClick={() => onChoose('regular')}>
          <span className="chooser-icon">
            <Icon name="message" size={18} />
          </span>
          <span className="chooser-text">
            <span className="chooser-title">常规会话</span>
            <span className="chooser-desc">自由设定情境与角色，AI 数量与配置完全自定义。</span>
          </span>
          <Icon name="chevron-right" size={14} />
        </button>

        <button type="button" className="chooser-item" onClick={() => onChoose('story37')}>
          <span className="chooser-icon">
            <Icon name="users" size={18} />
          </span>
          <span className="chooser-text">
            <span className="chooser-title">STORY NO.37</span>
            <span className="chooser-desc">
              固定剧本模式：7 名玩家，由 GM 分配七张角色卡后自动开局。
            </span>
          </span>
          <Icon name="chevron-right" size={14} />
        </button>
      </div>
    </Modal>
  );
}
