#include <iostream>
#include <vector>
using namespace std;

int counter = 0;

class Point {
    int x;
    int y;
};

int main() {
    int value = 5;
    int& alias = value;
    string name;
    vector<int> numbers;
    int shifted = value << 2;
    printf("%d\n", value);
    return 0;
}
