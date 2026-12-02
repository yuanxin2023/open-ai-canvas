const POLICE_FILING_PATTERN = /^[\p{Script=Han}]+公网安备 *([0-9]{14}) *号$/u;

export function policeFilingQueryURL(number: string): string | null {
    const match = POLICE_FILING_PATTERN.exec(number);
    return match ? `https://beian.mps.gov.cn/#/query/webSearch?code=${match[1]}` : null;
}
