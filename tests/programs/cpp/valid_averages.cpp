#include <iostream>

// No using line: every standard name is written with std::
double average(int total, int count) {
    return 1.0 * total / count;
}

bool isPrime(int n) {
    if (n < 2) {
        return false;
    }
    for (int d = 2; d * d <= n; d++) {
        if (n % d == 0) {
            return false;
        }
    }
    return true;
}

int main() {
    int scores[4];
    int total = 0;
    for (int i = 0; i < 4; i++) {
        std::cin >> scores[i];
        total += scores[i];
    }
    std::cout << "Average: " << average(total, 4) << std::endl;
    std::cout << "One third: " << 1 / 3.0 << std::endl;
    std::cout << "Big: " << 2500000.0 * 4 << std::endl;
    std::cout << "Is 29 prime? " << isPrime(29) << std::endl;
    std::cout << "First letter: " << 'C' << std::endl;
    return 0;
}
