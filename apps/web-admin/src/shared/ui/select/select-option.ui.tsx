import React, { forwardRef, SelectHTMLAttributes, useId } from 'react';
import styled from 'styled-components';

/* ------------------------------
     Interfaces & Types
  ------------------------------ */
export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  error?: boolean;
  width?: string;
  padding?: string;
  borderRadius?: string;
  borderColor?: string;
  focusRingColor?: string;
  options?: SelectOption[];
}

interface StyledSelectProps {
  $error?: boolean;
  width?: string;
  padding?: string;
  borderRadius?: string;
  borderColor?: string;
  focusRingColor?: string;
}

/* ------------------------------
     Styled Components
  ------------------------------ */
const StyledSelect = styled.select<StyledSelectProps>`
  width: ${({ width }) => width || '100%'};
  padding: ${({ padding }) => padding || '0.65rem 1rem'};
  border: 1px solid
    ${({ $error, borderColor, theme }) =>
      $error ? theme.colors.error : borderColor || theme.colors.border.default};
  border-radius: ${({ borderRadius }) => borderRadius || '10px'};
  outline: none;
  background-color: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  appearance: none;
  background-image: url("data:image/svg+xml;charset=US-ASCII,%3Csvg width='10' height='7' viewBox='0 0 10 7' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1L5 5L9 1' stroke='%238e918f' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0.75rem center;
  transition:
    box-shadow 0.16s ease,
    border-color 0.16s ease;

  &:hover {
    border-color: ${({ $error, borderColor, theme }) =>
      $error ? theme.colors.error : borderColor || theme.colors.border.medium};
  }

  &:focus {
    box-shadow: 0 0 0 2px
      ${({ $error, theme }) =>
        $error
          ? 'rgba(242, 139, 130, 0.28)'
          : theme.mode === 'dark'
            ? 'rgba(168, 199, 250, 0.22)'
            : 'rgba(11, 87, 208, 0.16)'};
    border-color: ${({ $error, focusRingColor, theme }) =>
      $error ? theme.colors.error : focusRingColor || theme.colors.active};
  }
`;

const FieldGroup = styled.div`
  margin-bottom: 1.25rem;
  display: flex;
  flex-direction: column;
`;

const GroupLabel = styled.label`
  margin-bottom: 0.45rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`;

/* ------------------------------
     Components
  ------------------------------ */
const SelectInput = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      options,
      error = false,
      width,
      padding,
      borderRadius,
      borderColor,
      focusRingColor,
      children,
      ...props
    },
    ref,
  ) => (
    <StyledSelect
      ref={ref}
      $error={error}
      width={width}
      padding={padding}
      borderRadius={borderRadius}
      borderColor={borderColor}
      focusRingColor={focusRingColor}
      {...props}
    >
      {options
        ? options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.disabled}
            >
              {option.label}
            </option>
          ))
        : children}
    </StyledSelect>
  ),
);

SelectInput.displayName = 'SelectInput';

export const SelectField: React.FC<
  {
    label: string;
    error?: boolean;
    options?: SelectOption[];
  } & SelectHTMLAttributes<HTMLSelectElement>
> = ({ label, options, error, id, ...props }) => {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <FieldGroup>
      <GroupLabel htmlFor={inputId}>{label}</GroupLabel>
      <SelectInput options={options} error={error} id={inputId} {...props} />
    </FieldGroup>
  );
};
