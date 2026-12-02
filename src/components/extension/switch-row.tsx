import * as React from 'react';
import { cn } from '../../lib/utils.ts';
import { Switch } from '../ui/switch.tsx';

export interface SwitchRowProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

/**
 * Penpot draws the switch track under its own label on the Toolbar and
 * Settings boards. The intended row is `label · spacer · Switch(32×18)`,
 * which is what this component renders.
 */
const SwitchRow = React.forwardRef<HTMLDivElement, SwitchRowProps>(
  ({ className, label, checked, onCheckedChange, disabled = false, id, ...props }, ref) => {
    const generatedId = React.useId();
    const switchId = id ?? generatedId;

    return (
      <div
        ref={ref}
        className={cn('flex h-5 items-center justify-between gap-3', className)}
        {...props}
      >
        <label
          htmlFor={switchId}
          className={cn(
            'min-w-0 flex-1 truncate text-12 font-medium leading-none text-foreground',
            disabled && 'opacity-50',
          )}
        >
          {label}
        </label>
        <Switch
          id={switchId}
          checked={checked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
        />
      </div>
    );
  },
);
SwitchRow.displayName = 'SwitchRow';

export { SwitchRow };
